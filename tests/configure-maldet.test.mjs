import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { enablePublicScanning, hasDefaultUserAcl, patchInit } from '../scripts/configure-maldet.mjs';

const originalInit = `prerun() {
	for _dir in "$sigdir" "$logdir" "$tmpdir" "$sessdir" "$quardir"; do
		:
	done
}
_lmd_elog_init() {
	# Audit trail — disabled for non-root users
	if [ "$(id -u)" -eq 0 ]; then
		ELOG_AUDIT_FILE="$logdir/audit.log"
		[ -d "$logdir" ] || command mkdir -m 750 "$logdir" 2>/dev/null  # safe: dir may exist from concurrent run
	else
		unset ELOG_AUDIT_FILE
	fi
}
`;

test('configuration and known upstream patch are idempotent and reject unexpected input', () => {
  const config = '# comment\nscan_user_access="0"\nautoupdate_version="1"\n';
  const enabled = enablePublicScanning(config);
  assert.equal(enabled, '# comment\nscan_user_access="1"\nautoupdate_version="1"\n');
  assert.equal(enablePublicScanning(enabled), enabled);
  assert.throws(() => enablePublicScanning(`${config}scan_user_access="0"\n`));
  assert.throws(() => enablePublicScanning('scan_user_access="$VALUE"\n'));
  const patched = patchInit(originalInit);
  assert.equal(patchInit(patched), patched);
  assert.throws(() => patchInit(originalInit.replace('unset ELOG_AUDIT_FILE', ':')));
  assert.throws(() => patchInit(originalInit + originalInit));
  assert.equal(hasDefaultUserAcl('user:nobody:r-x\ndefault:user:nobody:r-x\ndefault:mask::r-x\n', 'nobody'), true);
  assert.equal(hasDefaultUserAcl('user:nobody:r-x\n', 'nobody'), false);
  assert.equal(hasDefaultUserAcl('default:user:other:r-x\ndefault:mask::r-x\n', 'nobody'), false);
  assert.equal(hasDefaultUserAcl('default:user:nobody:r-x\ndefault:mask::r--\n', 'nobody'), false);
});

test('default ACL detection handles getfacl output', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maldet-acl-test-'));
  try {
    const user = os.userInfo().username;
    const set = spawnSync('/usr/bin/setfacl', ['-m', `d:u:${user}:rX`, dir], { encoding: 'utf8' });
    if (set.error?.code === 'ENOENT') {
      t.skip('setfacl is not installed');
      return;
    }
    assert.equal(set.status, 0, set.stderr);
    const get = spawnSync('/usr/bin/getfacl', ['--absolute-names', '--omit-header', '--', dir], { encoding: 'utf8' });
    assert.equal(get.status, 0, get.stderr);
    assert.equal(hasDefaultUserAcl(get.stdout, user), true);
  } finally {
    fs.rmdirSync(dir);
  }
});

test('privileged setup checks, applies, and safely repeats on a fixture', (t) => {
  if (process.geteuid?.() !== 0) {
    t.skip('requires root for isolated ownership and ACL verification');
    return;
  }
  const base = fs.mkdtempSync('/usr/local/.maldet-gui-test-');
  const script = fileURLToPath(new URL('../scripts/configure-maldet.mjs', import.meta.url));
  const invoke = (...args) => spawnSync(process.execPath, [script, '--base-dir', base, '--user', 'nobody', ...args], {
    encoding: 'utf8',
  });
  try {
    fs.chmodSync(base, 0o755);
    fs.mkdirSync(path.join(base, 'internals'), { mode: 0o755 });
    fs.mkdirSync(path.join(base, 'sigs'), { mode: 0o750 });
    fs.mkdirSync(path.join(base, 'sigs', 'custom.yara.d'), { mode: 0o750 });
    fs.writeFileSync(path.join(base, 'maldet'), 'lmd_version="2.0.1"\n', { mode: 0o644 });
    fs.writeFileSync(path.join(base, 'conf.maldet'), 'scan_user_access="0"\nautoupdate_version="1"\n', { mode: 0o640 });
    fs.writeFileSync(path.join(base, 'internals', 'lmd_init.sh'), originalInit, { mode: 0o750 });
    for (const name of ['md5v2.dat', 'md5.dat', 'hex.dat', 'custom.hex.dat', 'custom.md5.dat', 'custom.sha256.dat', 'custom.yara']) {
      fs.writeFileSync(path.join(base, 'sigs', name), '', { mode: 0o640 });
    }

    assert.notEqual(invoke('--check').status, 0);
    const applied = invoke();
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(invoke('--check').status, 0);
    assert.equal(fs.readFileSync(path.join(base, 'conf.maldet'), 'utf8'), 'scan_user_access="1"\nautoupdate_version="1"\n');
    assert.equal(fs.readFileSync(path.join(base, 'internals', 'lmd_init.sh'), 'utf8'), patchInit(originalInit));
    assert.equal(fs.readdirSync(base).filter((name) => name.startsWith('.maldet-gui-backup-')).length, 1);
    assert.equal(invoke().status, 0);
    assert.equal(fs.readdirSync(base).filter((name) => name.startsWith('.maldet-gui-backup-')).length, 1);

    assert.equal(spawnSync('/usr/bin/setfacl', ['-x', 'd:u:nobody', path.join(base, 'sigs')]).status, 0);
    assert.match(invoke('--check').stderr, /Missing default signature ACL/);
    assert.equal(invoke().status, 0);
    assert.equal(invoke('--check').status, 0);

    fs.chmodSync(base, 0o777);
    assert.match(invoke().stderr, /Unsafe path/);
    fs.chmodSync(base, 0o755);
    fs.writeFileSync(path.join(base, 'maldet'), 'lmd_version="9.9.9"\n');
    const unsupported = invoke();
    assert.notEqual(unsupported.status, 0);
    assert.match(unsupported.stderr, /Unsupported Maldet version/);
    assert.equal(fs.readFileSync(path.join(base, 'conf.maldet'), 'utf8'), 'scan_user_access="1"\nautoupdate_version="1"\n');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
