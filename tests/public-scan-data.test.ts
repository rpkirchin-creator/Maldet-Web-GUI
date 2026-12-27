import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { HostEnvironment, LogsResponse, QuarantineResponse, ReportsResponse, ScanReportDetail } from '../src/shared/types.ts';

test('public scans use the server account’s directories and read both report formats', async (t) => {
  if (typeof process.geteuid !== 'function' || process.geteuid() === 0) {
    t.skip('requires a non-root account');
    return;
  }

  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'maldet-gui-test-'));
  const publicDir = path.join(base, 'pub', os.userInfo().username);
  const sessDir = path.join(publicDir, 'sess');
  const quarantineDir = path.join(publicDir, 'quar');
  fs.mkdirSync(sessDir, { recursive: true });
  fs.mkdirSync(quarantineDir);
  fs.mkdirSync(path.join(base, 'sess'));
  fs.writeFileSync(path.join(publicDir, 'event_log'), 'public scan event\n');
  fs.writeFileSync(path.join(quarantineDir, 'sample.dat'), 'quarantined sample');
  fs.writeFileSync(path.join(base, 'sess', 'session.260101-0103.1236'), 'HOST: root-only\n');

  const id = '260101-0101.1234';
  const header = [
    '#LMD:v1', 'scan', id, 'test-host', '/home/test', 'all',
    'Jan 01 2026 01:01:00 +0000', 'Jan 01 2026 01:02:00 +0000',
    '60', '1', '12', '1', '0', '2.0.1', '1', 'md5', 'clamav', '1', 'host-id',
  ].join('\t');
  fs.writeFileSync(
    path.join(sessDir, `session.tsv.${id}`),
    `${header}\nTest.Signature\t/home/test/file.php\t/quarantine/file\tCAV\tClamAV\n`,
  );
  fs.writeFileSync(path.join(sessDir, `session.${id}`), 'HOST: obsolete\n');
  fs.writeFileSync(
    path.join(sessDir, 'session.260101-0102.1235'),
    'HOST: legacy-host\nPATH: /home/legacy\nTOTAL FILES: 3\nTOTAL HITS: 0\n',
  );

  const listener = net.createServer();
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  assert(address && typeof address !== 'string');
  const port = address.port;
  await new Promise<void>((resolve, reject) => listener.close((err) => err ? reject(err) : resolve()));

  const server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production', MALDET_BASE_DIR: base },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  server.stdout.on('data', (data: Buffer) => { output += data.toString(); });
  server.stderr.on('data', (data: Buffer) => { output += data.toString(); });
  const url = `http://127.0.0.1:${port}`;

  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (server.exitCode !== null) throw new Error(`Test server exited: ${output}`);
      try {
        ready = (await fetch(`${url}/api/auth/status`)).ok;
        if (ready) break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    assert(ready, `Test server did not start: ${output}`);

    const environment = await (await fetch(`${url}/api/environment`)).json() as HostEnvironment;
    assert.equal(environment.sessDir, sessDir);
    assert.equal(environment.quarantineDir, quarantineDir);
    assert.equal(environment.eventLogPath, path.join(publicDir, 'event_log'));
    assert.equal(environment.reportCount, 2);

    const reports = await (await fetch(`${url}/api/reports`)).json() as ReportsResponse;
    assert.equal(reports.available, true);
    assert.equal(reports.reports.length, 2);
    assert.equal(reports.reports.find((report) => report.scanId === id)?.host, 'test-host');
    assert.equal(reports.reports.find((report) => report.scanId === id)?.totalFiles, 12);
    assert.equal(reports.reports.find((report) => report.scanId === '260101-0102.1235')?.host, 'legacy-host');

    const detail = await (await fetch(`${url}/api/reports/${id}`)).json() as ScanReportDetail;
    assert.equal(detail.totalHits, 1);
    assert.deepEqual(detail.hits.map(({ engine, signature, filePath, quarantinePath }) => ({
      engine, signature, filePath, quarantinePath,
    })), [{ engine: 'CAV', signature: 'Test.Signature', filePath: '/home/test/file.php', quarantinePath: '/quarantine/file' }]);

    const quarantine = await (await fetch(`${url}/api/quarantine`)).json() as QuarantineResponse;
    assert.equal(quarantine.quarantineDir, quarantineDir);
    assert.equal(quarantine.items[0]?.filename, 'sample.dat');
    const logs = await (await fetch(`${url}/api/logs`)).json() as LogsResponse;
    assert.equal(logs.logPath, path.join(publicDir, 'event_log'));
    assert.equal(logs.entries[0]?.raw, 'public scan event');

    fs.renameSync(publicDir, `${publicDir}.disabled`);
    const unavailable = await (await fetch(`${url}/api/reports`)).json() as ReportsResponse;
    assert.equal(unavailable.available, false);
    assert.deepEqual(unavailable.reports, []);
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill('SIGTERM');
      await exited;
    }
    fs.rmSync(base, { recursive: true, force: true });
  }
});
