#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const oldDirectories = '\tfor _dir in "$sigdir" "$logdir" "$tmpdir" "$sessdir" "$quardir"; do';
const newDirectories = [
  '\tlocal -a _dirs=("$tmpdir" "$sessdir" "$quardir")',
  '\tif [ "${pub:-0}" != "1" ]; then',
  '\t\t_dirs+=("$sigdir" "$logdir")',
  '\tfi',
  '\tfor _dir in "${_dirs[@]}"; do',
].join('\n');
const oldAudit = [
  '\t# Audit trail — disabled for non-root users',
  '\tif [ "$(id -u)" -eq 0 ]; then',
  '\t\tELOG_AUDIT_FILE="$logdir/audit.log"',
  '\t\t[ -d "$logdir" ] || command mkdir -m 750 "$logdir" 2>/dev/null  # safe: dir may exist from concurrent run',
  '\telse',
  '\t\tunset ELOG_AUDIT_FILE',
  '\tfi',
].join('\n');
const newAudit = [
  '\t# Public scan audit logs are separate from the root-owned system audit log.',
  '\tif [ "$(id -u)" -eq 0 ]; then',
  '\t\tELOG_AUDIT_FILE="$logdir/audit.log"',
  '\t\t[ -d "$logdir" ] || command mkdir -m 750 "$logdir" 2>/dev/null  # safe: dir may exist from concurrent run',
  '\telse',
  '\t\tELOG_LOG_DIR="$userbasedir/$user"',
  '\t\tELOG_AUDIT_FILE="$ELOG_LOG_DIR/audit.log"',
  '\tfi',
].join('\n');

function replaceUnique(text, before, after, label) {
  const oldCount = text.split(before).length - 1;
  const newCount = text.split(after).length - 1;
  if (oldCount === 1 && newCount === 0) return text.replace(before, after);
  if (oldCount === 0 && newCount === 1) return text;
  throw new Error(`Unsupported or ambiguous ${label}; no automatic patch was applied.`);
}

export function patchInit(text) {
  return replaceUnique(
    replaceUnique(text, oldDirectories, newDirectories, 'directory initialization'),
    oldAudit, newAudit, 'audit initialization',
  );
}

export function enablePublicScanning(text) {
  const expression = /^([ \t]*scan_user_access=)(?:"([01])"|'([01])'|([01]))[ \t]*$/gm;
  const matches = [...text.matchAll(expression)];
  const assignments = [...text.matchAll(/^[ \t]*scan_user_access[ \t]*=/gm)];
  if (matches.length !== 1 || assignments.length !== 1) {
    throw new Error('Expected exactly one supported scan_user_access assignment in conf.maldet.');
  }
  return text.replace(expression, '$1"1"');
}

function requireSecurePath(target, expectedType) {
  const absolute = path.resolve(target);
  let current = path.parse(absolute).root;
  const parts = absolute.slice(current.length).split(path.sep).filter(Boolean);
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const stat = fs.lstatSync(current);
    const last = index === parts.length - 1;
    if (stat.isSymbolicLink() || stat.uid !== 0 || (stat.mode & 0o022) !== 0) {
      throw new Error(`Unsafe path ${current}: it must be root-owned, not a symlink, and not writable by group or others.`);
    }
    if ((!last && !stat.isDirectory()) || (last && expectedType === 'directory' && !stat.isDirectory())
      || (last && expectedType === 'file' && !stat.isFile())) {
      throw new Error(`Unexpected file type: ${current}`);
    }
  }
}

function run(command, args) {
  execFileSync(command, args, { stdio: 'inherit' });
}

function checkAsUser(user, flag, target) {
  const result = spawnSync('/usr/sbin/runuser', ['-u', user, '--', '/usr/bin/test', flag, target], {
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`Could not check access to ${target} as ${user}.`);
  }
  return result.status === 0;
}

function accountInfo(user) {
  if (!/^[a-z_][a-z0-9_-]*\$?$/.test(user)) throw new Error('Invalid local account name.');
  const entry = execFileSync('/usr/bin/getent', ['passwd', user], { encoding: 'utf8' }).trim().split(':');
  const uid = Number(entry[2]);
  const gid = Number(entry[3]);
  if (entry[0] !== user || !Number.isInteger(uid) || uid <= 0 || !Number.isInteger(gid) || gid < 0) {
    throw new Error('Choose an existing non-root account.');
  }
  return { uid, gid };
}

function verifyPublicPaths(publicDir, uid) {
  for (const [target, isDir] of [
    [publicDir, true],
    [path.join(publicDir, 'sess'), true],
    [path.join(publicDir, 'quar'), true],
    [path.join(publicDir, 'tmp'), true],
    [path.join(publicDir, 'event_log'), false],
  ]) {
    const stat = fs.lstatSync(target);
    if (stat.isSymbolicLink() || stat.uid !== uid || (isDir ? !stat.isDirectory() : !stat.isFile())) {
      throw new Error(`Unexpected owner or file type at ${target}; inspect it before continuing.`);
    }
  }
}

function createPublicPaths(pubRoot, user, uid, gid) {
  const publicDir = path.join(pubRoot, user);
  if (!fs.existsSync(pubRoot)) fs.mkdirSync(pubRoot, { mode: 0o711 });
  requireSecurePath(pubRoot, 'directory');
  fs.chmodSync(pubRoot, fs.statSync(pubRoot).mode | 0o001);
  if (fs.existsSync(publicDir)) {
    verifyPublicPaths(publicDir, uid);
    return publicDir;
  }

  fs.mkdirSync(publicDir, { mode: 0o700 });
  const dirs = ['sess', 'quar', 'tmp'].map((name) => path.join(publicDir, name));
  for (const dir of dirs) fs.mkdirSync(dir, { mode: 0o750 });
  const eventLog = path.join(publicDir, 'event_log');
  fs.closeSync(fs.openSync(eventLog, 'wx', 0o640));
  for (const target of [...dirs, eventLog]) fs.chownSync(target, uid, gid);
  fs.chmodSync(publicDir, 0o750);
  fs.chownSync(publicDir, uid, gid);
  return publicDir;
}

function signaturePaths(base) {
  const directory = path.join(base, 'sigs');
  requireSecurePath(directory, 'directory');
  const required = [
    'md5v2.dat', 'md5.dat', 'hex.dat', 'custom.hex.dat',
    'custom.md5.dat', 'custom.sha256.dat', 'custom.yara',
  ];
  for (const name of required) requireSecurePath(path.join(directory, name), 'file');
  const files = [];
  const names = [
    ...required, 'sha256v2.dat', 'csig.dat', 'rfxn.hdb', 'rfxn.ndb',
    'rfxn.yara', 'custom.csig.dat', 'maldet.sigs.ver',
  ];
  for (const name of names) {
    const target = path.join(directory, name);
    if (!fs.existsSync(target)) continue;
    const stat = fs.lstatSync(target);
    if (!stat.isFile()) throw new Error(`Unexpected file type: ${target}`);
    requireSecurePath(target, 'file');
    files.push(target);
  }
  const yaraDir = path.join(directory, 'custom.yara.d');
  requireSecurePath(yaraDir, 'directory');
  for (const name of fs.readdirSync(yaraDir)) {
    if (!/\.(?:yar|yara)$/i.test(name)) continue;
    const target = path.join(yaraDir, name);
    const stat = fs.lstatSync(target);
    if (!stat.isFile()) throw new Error(`Unexpected file type: ${target}`);
    requireSecurePath(target, 'file');
    files.push(target);
  }
  return { directory, yaraDir, files };
}

function updateFile(target, content, backupDir, validateShell = false) {
  const tempDir = fs.mkdtempSync(path.join(path.dirname(target), '.maldet-gui-stage-'));
  const staged = path.join(tempDir, path.basename(target));
  try {
    run('/usr/bin/cp', ['--preserve=all', '--', target, path.join(backupDir, path.basename(target))]);
    run('/usr/bin/cp', ['--preserve=all', '--', target, staged]);
    fs.writeFileSync(staged, content);
    if (validateShell) run('/usr/bin/bash', ['-n', staged]);
    fs.renameSync(staged, target);
  } finally {
    if (fs.existsSync(staged)) fs.unlinkSync(staged);
    fs.rmdirSync(tempDir);
  }
}

export function hasDefaultUserAcl(acl, user) {
  const lines = acl.split('\n').map((line) => line.split('#')[0].trim());
  const entry = lines.find((line) => line.startsWith(`default:user:${user}:`));
  const mask = lines.find((line) => line.startsWith('default:mask::'));
  return /^r.x$/.test(entry?.split(':').at(-1) ?? '')
    && /^r.x$/.test(mask?.split(':').at(-1) ?? '');
}

function verifyAccess(user, uid, pubRoot, publicDir, sigs) {
  requireSecurePath(pubRoot, 'directory');
  verifyPublicPaths(publicDir, uid);
  for (const dir of [sigs.directory, sigs.yaraDir]) {
    const acl = execFileSync('/usr/bin/getfacl', ['--absolute-names', '--omit-header', '--', dir], { encoding: 'utf8' });
    if (!hasDefaultUserAcl(acl, user)) {
      throw new Error(`Missing default signature ACL for ${user} on ${dir}.`);
    }
  }
  for (const dir of [sigs.directory, sigs.yaraDir, publicDir, path.join(publicDir, 'sess'), path.join(publicDir, 'quar'), path.join(publicDir, 'tmp')]) {
    if (!checkAsUser(user, '-r', dir) || !checkAsUser(user, '-x', dir)) throw new Error(`${user} cannot access ${dir}.`);
  }
  for (const dir of [publicDir, path.join(publicDir, 'sess'), path.join(publicDir, 'quar'), path.join(publicDir, 'tmp')]) {
    if (!checkAsUser(user, '-w', dir)) throw new Error(`${user} cannot write to ${dir}.`);
  }
  for (const file of [...sigs.files, path.join(publicDir, 'event_log')]) {
    if (!checkAsUser(user, '-r', file)) throw new Error(`${user} cannot read ${file}.`);
  }
  if (!checkAsUser(user, '-w', path.join(publicDir, 'event_log'))) {
    throw new Error(`${user} cannot write to ${path.join(publicDir, 'event_log')}.`);
  }
}

function main() {
  const args = process.argv.slice(2);
  let user;
  let base = '/usr/local/maldetect';
  let check = false;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--user' && args[i + 1]) user = args[++i];
    else if (args[i] === '--base-dir' && args[i + 1]) base = args[++i];
    else if (args[i] === '--check') check = true;
    else throw new Error('Usage: sudo node scripts/configure-maldet.mjs --user ACCOUNT [--base-dir DIR] [--check]');
  }
  if (!user || !path.isAbsolute(base)) throw new Error('Provide --user ACCOUNT and an absolute --base-dir.');
  if (process.geteuid?.() !== 0) throw new Error('Run this script as root using sudo.');

  for (const tool of ['/usr/bin/getent', '/usr/bin/cp', '/usr/bin/bash', '/usr/bin/setfacl', '/usr/bin/getfacl', '/usr/sbin/runuser', '/usr/bin/test']) {
    fs.accessSync(tool, fs.constants.X_OK);
  }
  base = path.resolve(base);
  const { uid, gid } = accountInfo(user);
  const maldet = path.join(base, 'maldet');
  const config = path.join(base, 'conf.maldet');
  const init = path.join(base, 'internals', 'lmd_init.sh');
  for (const file of [maldet, config, init]) requireSecurePath(file, 'file');
  const version = fs.readFileSync(maldet, 'utf8').match(/^lmd_version="([^"]+)"$/m)?.[1];
  if (version !== '2.0.1') throw new Error(`Unsupported Maldet version ${version ?? '(unknown)'}; review the update before applying changes.`);
  const oldConfig = fs.readFileSync(config, 'utf8');
  const oldInit = fs.readFileSync(init, 'utf8');
  const newConfig = enablePublicScanning(oldConfig);
  const newInit = patchInit(oldInit);
  const sigs = signaturePaths(base);
  const pubRoot = path.join(base, 'pub');
  const publicDir = path.join(pubRoot, user);
  if (fs.existsSync(pubRoot)) {
    requireSecurePath(pubRoot, 'directory');
    if (fs.existsSync(publicDir)) verifyPublicPaths(publicDir, uid);
  }

  if (check) {
    if (oldConfig !== newConfig || oldInit !== newInit) throw new Error('Public scanning or the compatibility patch needs to be applied.');
    verifyAccess(user, uid, pubRoot, publicDir, sigs);
    console.log(`Maldet ${version} public-scan setup is ready for ${user}.`);
    console.log('Automatic version updates can overwrite this patch; rerun --check after updates.');
    return;
  }

  let backupDir;
  try {
    if (oldConfig !== newConfig || oldInit !== newInit) {
      backupDir = fs.mkdtempSync(path.join(base, '.maldet-gui-backup-'));
      fs.chmodSync(backupDir, 0o700);
      console.log(`Backups: ${backupDir}`);
      if (oldInit !== newInit) updateFile(init, newInit, backupDir, true);
      if (oldConfig !== newConfig) updateFile(config, newConfig, backupDir);
    }
    createPublicPaths(pubRoot, user, uid, gid);
    for (const dir of [sigs.directory, sigs.yaraDir]) {
      run('/usr/bin/setfacl', ['-m', `u:${user}:rx,d:u:${user}:rX`, '--', dir]);
    }
    if (sigs.files.length) run('/usr/bin/setfacl', ['-m', `u:${user}:r`, '--', ...sigs.files]);
    verifyAccess(user, uid, pubRoot, publicDir, sigs);
    console.log(`Configured public scans for ${user}. Automatic Maldet version updates were not changed.`);
    console.log('WARNING: Automatic version updates can overwrite this patch without notice.');
    console.log('After any Maldet update, run this script with --check and reapply only if its version is supported.');
  } catch (error) {
    if (backupDir) console.error(`Setup may be incomplete. Original files are in ${backupDir}.`);
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`Maldet setup failed: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
