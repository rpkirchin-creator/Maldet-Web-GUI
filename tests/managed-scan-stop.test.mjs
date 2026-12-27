import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

async function waitFor(check, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for scan state');
}

function isRunning(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0] !== 'Z';
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

test('stops only GUI-managed scan processes and confirms exit', { skip: process.platform !== 'linux' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maldet-managed-test-'));
  const executable = path.join(dir, 'fake-maldet.cjs');
  const workerPidFile = path.join(dir, 'worker.pid');
  const argsFile = path.join(dir, 'args.json');
  const fastFile = path.join(dir, 'fast');
  const quickParentFile = path.join(dir, 'quick-parent');
  fs.writeFileSync(executable, `#!/usr/bin/env node
const fs = require('node:fs');
const { spawn } = require('node:child_process');
fs.writeFileSync(process.env.TEST_ARGS, JSON.stringify(process.argv.slice(2)));
if (fs.existsSync(process.env.TEST_FAST)) process.exit(0);
process.on('SIGTERM', () => { if (fs.existsSync(process.env.TEST_QUICK_PARENT)) process.exit(0); });
const code = "process.on('SIGTERM', () => {}); process.send('ready'); setInterval(() => {}, 1000)";
const child = spawn(process.execPath, ['-e', code, '--', 'maldet-fake', '-a', process.env.TEST_DIR], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
child.once('message', () => {
  fs.writeFileSync(process.env.TEST_WORKER_PID, String(child.pid));
  console.log('READY');
});
setInterval(() => {}, 1000);
`, { mode: 0o755 });

  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  assert(address && typeof address !== 'string');
  const port = address.port;
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));

  const server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
      MALDET_BIN: executable, MALDET_BASE_DIR: dir, MALDET_ALLOWED_ROOTS: dir,
      TEST_DIR: dir, TEST_ARGS: argsFile, TEST_WORKER_PID: workerPidFile,
      TEST_FAST: fastFile, TEST_QUICK_PARENT: quickParentFile,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverOutput = '';
  server.stdout.on('data', (data) => { serverOutput += data; });
  server.stderr.on('data', (data) => { serverOutput += data; });
  const unrelated = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}`;
  let scanPid;
  let workerPid;

  try {
    await waitFor(async () => {
      if (server.exitCode !== null) throw new Error(`Test server exited: ${serverOutput}`);
      try { return (await fetch(`${url}/api/auth/status`)).ok; } catch { return false; }
    });
    const payload = {
      mode: 'all', targetPath: dir, recentDays: 7, background: true,
      useClamscan: false, useYara: false, alertOnly: true,
    };
    const post = (route, body) => fetch(`${url}${route}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const validation = await (await post('/api/scans/validate', payload)).json();
    assert(!validation.args.includes('-b'));

    const start = await post('/api/scans', payload);
    assert.equal(start.status, 202);
    const job = (await start.json()).job;
    scanPid = job.pid;
    assert(Number.isInteger(scanPid) && scanPid > 1);
    assert.equal(job.background, false);
    assert.equal(job.stopRequested, false);

    await waitFor(async () => {
      const state = await (await fetch(`${url}/api/scans/active`)).json();
      return state.active?.stdoutTail.includes('READY') && fs.existsSync(workerPidFile);
    });
    workerPid = Number(fs.readFileSync(workerPidFile, 'utf8'));
    assert(!JSON.parse(fs.readFileSync(argsFile, 'utf8')).includes('-b'));
    const active = await (await fetch(`${url}/api/scans/active`)).json();
    assert(!active.externalScans.some((entry) => entry.pid === workerPid));
    assert.equal((await post(`/api/scans/${unrelated.pid}/stop`, {})).status, 404);
    assert.equal(isRunning(unrelated.pid), true);

    const beforeStop = Date.now();
    const stop = await post(`/api/scans/${job.id}/stop`, {});
    assert.equal(stop.status, 202);
    const stopping = (await stop.json()).job;
    assert.equal(stopping.status, 'running');
    assert.equal(stopping.stopRequested, true);
    assert.equal(stopping.completedAt, null);
    assert.equal((await post(`/api/scans/${job.id}/stop`, {})).status, 409);
    assert.equal((await post('/api/scans', payload)).status, 409);

    const stopped = await waitFor(async () => {
      const state = await (await fetch(`${url}/api/scans/active`)).json();
      return state.active?.status === 'stopped' ? state : null;
    });
    assert(Date.now() - beforeStop >= 4500, 'expected SIGKILL fallback after the grace period');
    assert.equal(stopped.active.pid, scanPid);
    assert.equal(stopped.history.filter((entry) => entry.id === job.id).length, 1);
    await waitFor(() => !isRunning(workerPid));
    assert.equal(isRunning(scanPid), false);
    assert.equal(isRunning(unrelated.pid), true);
    assert.equal((await post(`/api/scans/${job.id}/stop`, {})).status, 404);

    fs.writeFileSync(quickParentFile, '');
    fs.unlinkSync(workerPidFile);
    const second = await post('/api/scans', payload);
    assert.equal(second.status, 202);
    const secondJob = (await second.json()).job;
    scanPid = secondJob.pid;
    await waitFor(async () => {
      const state = await (await fetch(`${url}/api/scans/active`)).json();
      return state.active?.id === secondJob.id && state.active.stdoutTail.includes('READY') && fs.existsSync(workerPidFile);
    });
    workerPid = Number(fs.readFileSync(workerPidFile, 'utf8'));
    assert.equal((await post(`/api/scans/${secondJob.id}/stop`, {})).status, 202);
    await waitFor(() => !isRunning(scanPid), 3000);
    assert.equal(isRunning(workerPid), true);
    const waiting = await (await fetch(`${url}/api/scans/active`)).json();
    assert.equal(waiting.active.status, 'running');
    assert.equal(waiting.active.stopRequested, true);
    await waitFor(async () => {
      const state = await (await fetch(`${url}/api/scans/active`)).json();
      return state.active?.id === secondJob.id && state.active.status === 'stopped';
    });
    assert.equal(isRunning(workerPid), false);
    assert.equal(isRunning(unrelated.pid), true);

    fs.writeFileSync(fastFile, '');
    const next = await post('/api/scans', payload);
    assert.equal(next.status, 202);
    const nextJob = (await next.json()).job;
    await waitFor(async () => {
      const state = await (await fetch(`${url}/api/scans/active`)).json();
      return state.active?.id === nextJob.id && state.active.status === 'completed';
    });
  } finally {
    for (const pid of [scanPid, workerPid]) {
      if (!pid) continue;
      try {
        const command = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8');
        if (command.includes(dir)) process.kill(pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error;
      }
    }
    if (unrelated.exitCode === null && unrelated.signalCode === null) {
      const exited = once(unrelated, 'exit');
      unrelated.kill('SIGTERM');
      await exited;
    }
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill('SIGTERM');
      await exited;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
