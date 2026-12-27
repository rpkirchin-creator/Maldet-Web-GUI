import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { isLiveGroupMember, listLiveGroupMembers, type ProcessIdentity } from './src/server/processGroups.ts';
import { buildCommandPreview, buildMaldetArgs } from './src/shared/commandBuilder.ts';
import type {
  ActiveScansResponse,
  AuthStatus,
  CommandActionResult,
  ConfFieldType,
  ConfResponse,
  ConfSettingField,
  CronFileStatus,
  CronStatusResponse,
  EventLogEntry,
  ExternalScanProcess,
  FileHit,
  HostEnvironment,
  IgnoreListKey,
  IgnoreListResponse,
  LogsResponse,
  MonitorStatusResponse,
  QuarantineItem,
  QuarantineResponse,
  ReportRemediationAction,
  ReportsResponse,
  ScanJob,
  ScanMode,
  ScanReportDetail,
  ScanReportSummary,
  ScanRequestPayload,
} from './src/shared/types.ts';

dotenv.config();

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const BASE_DIR = path.resolve(process.env.MALDET_BASE_DIR?.trim() || '/usr/local/maldetect');
const IS_ROOT = typeof process.geteuid === 'function' && process.geteuid() === 0;
const PUBLIC_DIR = IS_ROOT ? null : path.join(BASE_DIR, 'pub', os.userInfo().username);
const SESS_DIR = path.join(PUBLIC_DIR ?? BASE_DIR, 'sess');
const QUARANTINE_DIR = path.join(PUBLIC_DIR ?? BASE_DIR, PUBLIC_DIR ? 'quar' : 'quarantine');
const SIGS_DIR = path.join(BASE_DIR, 'sigs');
const CONF_PATH = path.join(BASE_DIR, 'conf.maldet');
const EVENT_LOG_PATH = path.join(PUBLIC_DIR ?? BASE_DIR, 'event_log');
const INTERNALS_CONF_PATH = path.join(BASE_DIR, 'internals', 'internals.conf');
const CRON_DAILY_PATH = '/etc/cron.daily/maldet';
const CRON_SIGUP_PATH = '/etc/cron.d/maldet-sigup';
const CRON_CUSTOM_PATH = '/etc/cron.d/maldet-custom';

const IGNORE_FILE_MAP: Record<IgnoreListKey, string> = {
  ignore_paths: path.join(BASE_DIR, 'ignore_paths'),
  ignore_sigs: path.join(BASE_DIR, 'ignore_sigs'),
  ignore_inotify: path.join(BASE_DIR, 'ignore_inotify'),
};

interface ConfSchemaItem {
  key: string;
  label: string;
  group: ConfSettingField['group'];
  description: string;
  type: ConfFieldType;
  defaultValue: string;
  options?: string[];
  min?: number;
  max?: number;
}

const CONF_SCHEMA: ConfSchemaItem[] = [
  {
    key: 'email_alert',
    label: 'Email Alerts',
    group: 'Alerts',
    description: 'Send email notifications when scan hits are detected.',
    type: 'boolean',
    defaultValue: '0',
  },
  {
    key: 'email_addr',
    label: 'Alert Recipient',
    group: 'Alerts',
    description: 'Destination email address for scan reports.',
    type: 'email',
    defaultValue: '',
  },
  {
    key: 'email_ignore_clean',
    label: 'Skip Cleaned Alerts',
    group: 'Alerts',
    description: 'Suppress alerts when all detected hits are cleaned automatically.',
    type: 'boolean',
    defaultValue: '1',
  },
  {
    key: 'scan_clamscan',
    label: 'Use ClamAV Scanner',
    group: 'Scanning',
    description: 'Use ClamAV binary with LMD signatures to accelerate scans.',
    type: 'boolean',
    defaultValue: '1',
  },
  {
    key: 'scan_yara',
    label: 'Enable YARA Rules',
    group: 'Scanning',
    description: 'Run native YARA rule matching during scans.',
    type: 'boolean',
    defaultValue: '0',
  },
  {
    key: 'scan_max_depth',
    label: 'Max Directory Depth',
    group: 'Scanning',
    description: 'Maximum folder traversal depth during recursive scans.',
    type: 'number',
    defaultValue: '15',
    min: 1,
    max: 100,
  },
  {
    key: 'scan_max_filesize',
    label: 'Max File Size',
    group: 'Scanning',
    description: 'Upper file size limit (e.g. 2048k or 10M).',
    type: 'text',
    defaultValue: '2048k',
  },
  {
    key: 'quarantine_hits',
    label: 'Quarantine Hits',
    group: 'Quarantine',
    description: 'Automatically isolate detected malware files into quarantine.',
    type: 'boolean',
    defaultValue: '0',
  },
  {
    key: 'quarantine_clean',
    label: 'Clean Injections',
    group: 'Quarantine',
    description: 'Attempt to strip string-based injections (requires quarantine_hits=1).',
    type: 'boolean',
    defaultValue: '0',
  },
  {
    key: 'quarantine_suspend_user',
    label: 'Suspend Hit Users',
    group: 'Quarantine',
    description: 'Suspend local user accounts tied to malware hits (use carefully).',
    type: 'boolean',
    defaultValue: '0',
  },
  {
    key: 'autoupdate_signatures',
    label: 'Auto-Update Signatures',
    group: 'Updates',
    description: 'Fetch latest malware definitions during cron runs.',
    type: 'boolean',
    defaultValue: '1',
  },
  {
    key: 'autoupdate_version',
    label: 'Auto-Update Version',
    group: 'Updates',
    description: 'Automatically check and update LMD application version.',
    type: 'boolean',
    defaultValue: '1',
  },
  {
    key: 'sigup_interval',
    label: 'Signature Update Interval (hrs)',
    group: 'Updates',
    description: 'Frequency used by /etc/cron.d/maldet-sigup for signature refreshes.',
    type: 'number',
    defaultValue: '6',
    min: 1,
    max: 168,
  },
  {
    key: 'default_monitor_mode',
    label: 'Default Monitor Mode',
    group: 'Monitor',
    description: 'Default watch target used by the service unit on startup.',
    type: 'select',
    defaultValue: 'users',
    options: ['users', 'paths'],
  },
  {
    key: 'inotify_sleep',
    label: 'Inotify Sleep (sec)',
    group: 'Monitor',
    description: 'Delay between processing batches of real-time file events.',
    type: 'number',
    defaultValue: '15',
    min: 1,
    max: 300,
  },
  {
    key: 'inotify_minuid',
    label: 'Inotify Min UID',
    group: 'Monitor',
    description: 'Minimum user UID watched in users monitor mode.',
    type: 'number',
    defaultValue: '500',
    min: 0,
    max: 65535,
  },
  {
    key: 'inotify_docroot',
    label: 'Inotify Docroots',
    group: 'Monitor',
    description: 'Comma-separated web roots under user home directories.',
    type: 'text',
    defaultValue: 'public_html,public_ftp',
  },
];

const CRON_FIELD_REGEX = /^(\*|[0-9]+|[0-9]+-[0-9]+|\*\/[0-9]+)(,(\*|[0-9]+|[0-9]+-[0-9]+|\*\/[0-9]+))*$/;
const EMAIL_REGEX = /^[^\s@"'`;|&$`()<>]+@[^\s@"'`;|&$`()<>]+\.[^\s@"'`;|&$`()<>]+$/;
const FILESIZE_REGEX = /^[0-9]+[kKmMgGbB]?$/;
const DOCROOT_REGEX = /^[A-Za-z0-9_.,-]+$/;

const DEFAULT_ALLOWED_ROOTS = ['/var/www', '/home', '/tmp'];
const ALLOWED_ROOTS: string[] = (
  process.env.MALDET_ALLOWED_ROOTS
    ? process.env.MALDET_ALLOWED_ROOTS.split(',')
    : DEFAULT_ALLOWED_ROOTS
)
  .map((entry) => entry.trim())
  .filter((entry) => entry.startsWith('/') && entry.length > 1 && !entry.includes('\0'))
  .map((entry) => path.resolve(entry));

if (ALLOWED_ROOTS.length === 0) {
  ALLOWED_ROOTS.push(...DEFAULT_ALLOWED_ROOTS);
}

const SCAN_ID_REGEX = /^[0-9]{6}-[0-9]{4}\.[0-9]+$/;
const REPORT_ID_IN_TEXT_REGEX = /--report\s+([0-9]{6}-[0-9]{4}\.[0-9]+)/;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_OUTPUT_LINES = 400;
const MAX_STORED_JOBS = 12;
const MAX_LOG_READ_BYTES = 192 * 1024;
const LOGIN_WINDOW_MS = 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

// In-memory authentication state.
// If MALDET_ADMIN_PASSCODE is set in env, it always overrides any claimed fallback hash.
interface StoredCredential {
  salt: Buffer;
  hash: Buffer;
}

interface SessionRecord {
  createdAt: number;
  expiresAt: number;
  mode: 'env' | 'claimed';
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

let claimedCredential: StoredCredential | null = null;
const sessions = new Map<string, SessionRecord>();
const loginAttempts = new Map<string, RateLimitEntry>();

function getEnvPasscode(): string {
  return (process.env.MALDET_ADMIN_PASSCODE || '').trim();
}

function hashPassword(password: string, salt?: Buffer): StoredCredential {
  const usedSalt = salt ?? crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, usedSalt, 64);
  return { salt: usedSalt, hash };
}

function verifyPasswordAgainstEnv(candidate: string, envPasscode: string): boolean {
  const salt = crypto.randomBytes(16);
  const expected = crypto.scryptSync(envPasscode, salt, 64);
  const actual = crypto.scryptSync(candidate, salt, 64);
  return crypto.timingSafeEqual(expected, actual);
}

function verifyPasswordAgainstStored(candidate: string, cred: StoredCredential): boolean {
  const actual = crypto.scryptSync(candidate, cred.salt, 64);
  if (actual.length !== cred.hash.length) {
    return false;
  }
  return crypto.timingSafeEqual(actual, cred.hash);
}

function createSession(mode: 'env' | 'claimed'): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  sessions.set(token, {
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
    mode,
  });
  return token;
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') {
    return null;
  }
  const match = header.match(/^Bearer\s+([a-fA-F0-9]{32,128})$/);
  return match ? match[1] : null;
}

function getValidSession(req: express.Request): { token: string; record: SessionRecord } | null {
  const token = extractBearerToken(req);
  if (!token) {
    return null;
  }
  const record = sessions.get(token);
  if (!record) {
    return null;
  }
  if (Date.now() > record.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return { token, record };
}

function getAuthMode(): AuthStatus['mode'] {
  if (getEnvPasscode().length > 0) {
    return 'env';
  }
  if (claimedCredential !== null) {
    return 'claimed';
  }
  return 'setup_required';
}

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return true;
  }
  if (entry.count >= LOGIN_MAX_ATTEMPTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

function clearLoginRateLimit(ip: string): void {
  loginAttempts.delete(ip);
}

function requireAuth(
  _req: express.Request,
  _res: express.Response,
  next: express.NextFunction,
): void {
  // Login form disabled for local/SSH-tunneled console usage.
  // Bind to HOST=127.0.0.1 or place behind a reverse proxy with authentication in production.
  next();
}

// Host detection helpers (read-only, no shell invocation).
function isReadableDir(dirPath: string): boolean {
  try {
    const stat = fs.statSync(dirPath);
    if (!stat.isDirectory()) return false;
    fs.accessSync(dirPath, fs.constants.R_OK | fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function isReadableFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    fs.accessSync(filePath, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function isExecutableFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function findBinaryOnPath(name: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('which', [name], {
      timeout: 2000,
      windowsHide: true,
    });
    const resolved = stdout.trim().split('\n')[0]?.trim();
    if (resolved && path.isAbsolute(resolved) && isExecutableFile(resolved)) {
      return resolved;
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveMaldetBinary(): Promise<string | null> {
  const explicit = process.env.MALDET_BIN?.trim();
  if (explicit && path.isAbsolute(explicit) && isExecutableFile(explicit)) {
    return path.resolve(explicit);
  }

  const candidates = [
    '/usr/local/sbin/maldet',
    path.join(BASE_DIR, 'maldet'),
    '/usr/sbin/maldet',
    '/usr/bin/maldet',
  ];

  for (const candidate of candidates) {
    if (isExecutableFile(candidate)) {
      return path.resolve(candidate);
    }
  }

  return findBinaryOnPath('maldet');
}

function readMaldetVersion(maldetPath: string | null): string | null {
  const candidates: string[] = [INTERNALS_CONF_PATH];
  if (maldetPath) {
    candidates.push(maldetPath);
  }

  for (const filePath of candidates) {
    if (!isReadableFile(filePath)) continue;
    try {
      const content = fs.readFileSync(filePath, 'utf8').slice(0, 8192);
      const match = content.match(/^\s*ver=["']?([0-9]+\.[0-9]+(?:\.[0-9]+)?)["']?/m);
      if (match) {
        return match[1];
      }
      const headerMatch = content.match(/Linux Malware Detect v([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i);
      if (headerMatch) {
        return headerMatch[1];
      }
    } catch {
      // Ignore unreadable metadata files
    }
  }

  return null;
}

function listSessionFilenames(): string[] {
  if (!isReadableDir(SESS_DIR)) {
    return [];
  }
  try {
    const reports = new Map<string, string>();
    for (const name of fs.readdirSync(SESS_DIR)) {
      const tsv = name.startsWith('session.tsv.');
      const prefix = tsv ? 'session.tsv.' : 'session.';
      if (!name.startsWith(prefix)) continue;
      const scanId = name.slice(prefix.length);
      if (SCAN_ID_REGEX.test(scanId) && (tsv || !reports.has(scanId))) {
        reports.set(scanId, name);
      }
    }
    return [...reports.values()];
  } catch {
    return [];
  }
}

function listQuarantineFilenames(): string[] {
  if (!isReadableDir(QUARANTINE_DIR)) {
    return [];
  }
  try {
    return fs.readdirSync(QUARANTINE_DIR).filter((name) => {
      if (!name || name === '.' || name === '..' || name.endsWith('.info')) {
        return false;
      }
      const fullPath = path.join(QUARANTINE_DIR, name);
      try {
        const lstat = fs.lstatSync(fullPath);
        return lstat.isFile();
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

function validateQuarantineFilename(raw: unknown): { ok: true; filename: string; fullPath: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Invalid quarantine filename.' };
  }
  const filename = raw.trim();
  if (
    !filename ||
    filename.length > 255 ||
    filename === '.' ||
    filename === '..' ||
    filename.startsWith('-') ||
    filename.includes('/') ||
    filename.includes('\\') ||
    filename.includes('..') ||
    filename.endsWith('.info') ||
    !/^[A-Za-z0-9._+@-]+$/.test(filename)
  ) {
    return { ok: false, error: 'Invalid quarantine filename format.' };
  }

  const resolvedDir = path.resolve(QUARANTINE_DIR);
  const fullPath = path.resolve(resolvedDir, filename);
  if (!fullPath.startsWith(resolvedDir + path.sep)) {
    return { ok: false, error: 'Quarantine path is outside the allowed directory.' };
  }

  return { ok: true, filename, fullPath };
}

function parseQuarantineInfoFile(infoPath: string): {
  owner: string | null;
  group: string | null;
  mode: string | null;
  sizeBytes: number | null;
  md5: string | null;
  originalPath: string | null;
} | null {
  if (!isReadableFile(infoPath)) {
    return null;
  }
  try {
    const line = fs.readFileSync(infoPath, 'utf8').trim().split(/\r?\n/)[0] || '';
    if (!line) return null;
    const parts = line.split(':');
    if (parts.length < 9) {
      return null;
    }
    const [owner, group, mode, sizeRaw, md5, _atime, _mtime, _ctime, ...pathParts] = parts;
    const parsedSize = Number.parseInt(sizeRaw, 10);
    return {
      owner: owner || null,
      group: group || null,
      mode: mode || null,
      sizeBytes: Number.isFinite(parsedSize) ? parsedSize : null,
      md5: md5 || null,
      originalPath: pathParts.join(':') || null,
    };
  } catch {
    return null;
  }
}

function isWritableFile(filePath: string): boolean {
  try {
    fs.accessSync(filePath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function isWritableDir(dirPath: string): boolean {
  try {
    const stat = fs.statSync(dirPath);
    if (!stat.isDirectory()) return false;
    fs.accessSync(dirPath, fs.constants.W_OK | fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function readConfValues(filePath: string): Record<string, string> {
  const values: Record<string, string> = {};
  if (!isReadableFile(filePath)) return values;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const match = trimmed.match(/^([a-zA-Z0-9_]+)=["']?([^"'\r\n]*)["']?$/);
      if (match) {
        values[match[1]] = match[2];
      }
    }
  } catch {
    // Ignore unreadable config
  }
  return values;
}

function readSigMetadata(): {
  sigVersion: string | null;
  sigUpdatedAt: string | null;
  sigFileCount: number;
} {
  if (!isReadableDir(SIGS_DIR)) {
    return { sigVersion: null, sigUpdatedAt: null, sigFileCount: 0 };
  }
  let sigFileCount = 0;
  let latestMtime = 0;
  let sigVersion: string | null = null;

  try {
    const entries = fs.readdirSync(SIGS_DIR);
    for (const name of entries) {
      const fullPath = path.join(SIGS_DIR, name);
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        sigFileCount += 1;
        if (stat.mtimeMs > latestMtime) {
          latestMtime = stat.mtimeMs;
        }
      } catch {
        // Skip unreadable entry
      }
    }

    const verFile = path.join(SIGS_DIR, 'maldet.sigs.ver');
    if (isReadableFile(verFile)) {
      const rawVer = fs.readFileSync(verFile, 'utf8').trim().slice(0, 64);
      if (rawVer) sigVersion = rawVer;
    }
  } catch {
    // Ignore
  }

  return {
    sigVersion,
    sigUpdatedAt: latestMtime > 0 ? new Date(latestMtime).toISOString() : null,
    sigFileCount,
  };
}

async function getMonitorProcesses(): Promise<{ running: boolean; pids: number[]; commandLines: string[] }> {
  try {
    const { stdout } = await execFileAsync('pgrep', ['-a', '-f', 'inotifywait.*maldet|maldet.*--monitor'], {
      timeout: 2000,
      windowsHide: true,
    });
    const lines = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .filter((line) => !line.includes('pgrep'));

    const pids: number[] = [];
    for (const line of lines) {
      const pidMatch = line.match(/^(\d+)\s+/);
      if (pidMatch) {
        pids.push(Number.parseInt(pidMatch[1], 10));
      }
    }
    return { running: pids.length > 0, pids, commandLines: lines.slice(0, 10) };
  } catch {
    return { running: false, pids: [], commandLines: [] };
  }
}

function validateConfValue(item: ConfSchemaItem, raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: `${item.label} must be a string.` };
  }
  const value = raw.trim();
  if (/[\0\r\n"'`;|&$`()<>]/.test(value)) {
    return { ok: false, error: `${item.label} contains unsupported characters.` };
  }

  if (item.type === 'boolean') {
    if (value !== '0' && value !== '1') {
      return { ok: false, error: `${item.label} must be "0" or "1".` };
    }
    return { ok: true, value };
  }

  if (item.type === 'number') {
    const num = Number(value);
    if (!Number.isInteger(num) || (item.min !== undefined && num < item.min) || (item.max !== undefined && num > item.max)) {
      return {
        ok: false,
        error: `${item.label} must be a whole number between ${item.min ?? 0} and ${item.max ?? 999999}.`,
      };
    }
    return { ok: true, value: String(num) };
  }

  if (item.type === 'email') {
    if (value && !EMAIL_REGEX.test(value)) {
      return { ok: false, error: `${item.label} must be a valid email address or blank.` };
    }
    return { ok: true, value };
  }

  if (item.type === 'select') {
    if (!item.options?.includes(value)) {
      return { ok: false, error: `${item.label} must be one of: ${item.options?.join(', ')}.` };
    }
    return { ok: true, value };
  }

  if (item.key === 'scan_max_filesize' && value && !FILESIZE_REGEX.test(value)) {
    return { ok: false, error: 'Max File Size must look like 2048k or 10M.' };
  }

  if (item.key === 'inotify_docroot' && value && !DOCROOT_REGEX.test(value)) {
    return { ok: false, error: 'Inotify Docroots may only contain letters, numbers, dots, dashes, underscores, and commas.' };
  }

  return { ok: true, value };
}

function updateConfContent(existing: string, updates: Record<string, string>): string {
  const seen = new Set<string>();
  const lines = existing.split(/\r?\n/).map((line) => {
    const match = line.match(/^(\s*)([a-zA-Z0-9_]+)=.*/);
    if (match && Object.prototype.hasOwnProperty.call(updates, match[2])) {
      seen.add(match[2]);
      return `${match[1]}${match[2]}="${updates[match[2]]}"`;
    }
    return line;
  });

  const missing = Object.keys(updates).filter((key) => !seen.has(key));
  if (missing.length > 0) {
    lines.push('', '# Added by Maldet-Web-GUI');
    for (const key of missing) {
      lines.push(`${key}="${updates[key]}"`);
    }
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

async function detectHostEnvironment(): Promise<HostEnvironment> {
  const [maldetPath, clamscanPath, yaraPath, inotifyPath] = await Promise.all([
    resolveMaldetBinary(),
    findBinaryOnPath('clamscan'),
    findBinaryOnPath('yara'),
    findBinaryOnPath('inotifywait'),
  ]);

  const sessReadable = isReadableDir(SESS_DIR);
  const logReadable = isReadableFile(EVENT_LOG_PATH);
  const quarantineReadable = isReadableDir(QUARANTINE_DIR);
  const confReadable = isReadableFile(CONF_PATH);
  const confWritable = confReadable && isWritableFile(CONF_PATH);
  const existingRoots = ALLOWED_ROOTS.filter((dir) => isReadableDir(dir));

  return {
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.release()}`,
    isRoot: IS_ROOT,
    maldetAvailable: maldetPath !== null,
    maldetPath,
    maldetVersion: readMaldetVersion(maldetPath),
    baseDir: BASE_DIR,
    sessDir: SESS_DIR,
    quarantineDir: QUARANTINE_DIR,
    eventLogPath: EVENT_LOG_PATH,
    clamscanAvailable: clamscanPath !== null,
    yaraAvailable: yaraPath !== null,
    inotifyAvailable: inotifyPath !== null,
    sessReadable,
    logReadable,
    quarantineReadable,
    quarantineCount: quarantineReadable ? listQuarantineFilenames().length : 0,
    confReadable,
    confWritable,
    allowedRoots: ALLOWED_ROOTS,
    existingRoots,
    reportCount: sessReadable ? listSessionFilenames().length : 0,
    activeJobRunning: activeProcess !== null && activeJob?.status === 'running',
    checkedAt: new Date().toISOString(),
  };
}

// Strict input validation and path confinement.
function isInsideAllowedRoot(candidate: string, root: string): boolean {
  return candidate === root || candidate.startsWith(root + path.sep);
}

function validateScanTargetPath(rawPath: unknown): { ok: true; path: string } | { ok: false; error: string } {
  if (typeof rawPath !== 'string') {
    return { ok: false, error: 'Target path must be a string.' };
  }
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a target directory path to scan.' };
  }
  if (trimmed.length > 512) {
    return { ok: false, error: 'Target path is too long (maximum 512 characters).' };
  }
  if (/[\0\r\n;|&$`()<>]/.test(trimmed)) {
    return { ok: false, error: 'Target path contains unsupported characters.' };
  }
  if (!trimmed.startsWith('/')) {
    return { ok: false, error: 'Target path must be an absolute path starting with /.' };
  }

  const resolved = path.resolve(trimmed);
  const matchesConfiguredRoot = ALLOWED_ROOTS.some((root) => isInsideAllowedRoot(resolved, root));
  if (!matchesConfiguredRoot) {
    return {
      ok: false,
      error: `Path must stay within allowed scan roots: ${ALLOWED_ROOTS.join(', ')}.`,
    };
  }

  // If path exists on disk, verify symlink target also stays inside allowed roots.
  if (fs.existsSync(resolved)) {
    try {
      const realTarget = fs.realpathSync(resolved);
      const realAllowed = ALLOWED_ROOTS.map((root) => {
        try {
          return fs.realpathSync(root);
        } catch {
          return root;
        }
      });
      if (!realAllowed.some((root) => isInsideAllowedRoot(realTarget, root))) {
        return { ok: false, error: 'Resolved symlink points outside allowed scan roots.' };
      }
    } catch {
      return { ok: false, error: 'Unable to resolve the requested target path.' };
    }
  }

  return { ok: true, path: resolved };
}

function validateScanPayload(body: unknown): { ok: true; payload: ScanRequestPayload } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid scan request payload.' };
  }
  const raw = body as Record<string, unknown>;
  const mode: ScanMode = raw.mode === 'recent' ? 'recent' : raw.mode === 'all' ? 'all' : 'all';
  if (raw.mode !== 'all' && raw.mode !== 'recent') {
    return { ok: false, error: 'Scan mode must be "all" or "recent".' };
  }

  const pathCheck = validateScanTargetPath(raw.targetPath);
  if (!pathCheck.ok) {
    return pathCheck;
  }

  let recentDays = 7;
  if (mode === 'recent') {
    const parsedDays = Number(raw.recentDays);
    if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 365) {
      return { ok: false, error: 'Recent scan window must be a whole number between 1 and 365 days.' };
    }
    recentDays = parsedDays;
  }

  return {
    ok: true,
    payload: {
      mode,
      targetPath: pathCheck.path,
      recentDays,
      background: Boolean(raw.background),
      useClamscan: Boolean(raw.useClamscan),
      useYara: Boolean(raw.useYara),
      alertOnly: Boolean(raw.alertOnly),
    },
  };
}

// Active scan job manager (single concurrent scan process to protect server I/O).
let activeProcess: ChildProcess | null = null;
let activeJob: ScanJob | null = null;
let stopTimer: ReturnType<typeof setTimeout> | null = null;
interface StopState {
  process: ChildProcess;
  job: ScanJob;
  groupId: number;
  members: ProcessIdentity[];
  childClosed: boolean;
  exitCode: number | null;
  poller: ReturnType<typeof setInterval> | null;
  escalation: ReturnType<typeof setTimeout> | null;
  deadline: ReturnType<typeof setTimeout> | null;
}
let stopState: StopState | null = null;
const jobHistory: ScanJob[] = [];

function pushTail(target: string[], chunk: Buffer | string): void {
  const text = chunk.toString('utf8');
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const clean = line.trimEnd();
    if (!clean) continue;
    target.push(clean);
    if (target.length > MAX_OUTPUT_LINES) {
      target.splice(0, target.length - MAX_OUTPUT_LINES);
    }
  }
}

function recordCompletedJob(job: ScanJob): void {
  const snapshot: ScanJob = {
    ...job,
    stdoutTail: [...job.stdoutTail],
    stderrTail: [...job.stderrTail],
  };
  jobHistory.unshift(snapshot);
  if (jobHistory.length > MAX_STORED_JOBS) {
    jobHistory.length = MAX_STORED_JOBS;
  }
}

function finishScan(proc: ChildProcess, job: ScanJob, code: number | null, error?: string): void {
  if (job.status !== 'running') return;
  if (stopState?.process === proc) {
    if (stopState.poller) clearInterval(stopState.poller);
    if (stopState.escalation) clearTimeout(stopState.escalation);
    if (stopState.deadline) clearTimeout(stopState.deadline);
    stopState = null;
  }
  if (stopTimer) clearTimeout(stopTimer);
  stopTimer = null;
  job.exitCode = code;
  job.completedAt = new Date().toISOString();
  job.status = error ? 'failed' : job.stopRequested ? 'stopped' : code === 0 ? 'completed' : 'failed';
  job.errorMessage = error ?? (job.stopRequested
    ? 'Stopped by administrator.'
    : code === 0 ? null : `maldet exited with status code ${code}.`);
  if (activeProcess === proc) activeProcess = null;
  recordCompletedJob(job);
}

function refreshStoppingGroup(state: StopState): ProcessIdentity[] {
  const current = listLiveGroupMembers(state.groupId);
  if (current.length > 0 && !current.some((member) => state.members.some(
    (previous) => previous.pid === member.pid && previous.startTime === member.startTime,
  ))) {
    throw new Error('Cannot verify that the remaining process group belongs to this scan.');
  }
  state.members = current;
  if (current.length === 0 && state.childClosed) {
    finishScan(state.process, state.job, state.exitCode);
  }
  return current;
}

function checkStoppingGroup(state: StopState): ProcessIdentity[] {
  if (stopState !== state) return [];
  try {
    return refreshStoppingGroup(state);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error(`Unable to verify stopped scan: ${message}`);
    finishScan(state.process, state.job, state.exitCode, `Unable to verify stopped scan: ${message}`);
    return [];
  }
}

function detectScanIdFromLines(lines: string[]): string | null {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const match = lines[i].match(REPORT_ID_IN_TEXT_REGEX);
    if (match) {
      return match[1];
    }
  }
  return null;
}

// Report & event_log parsing helpers.
function parseKeyValuesFromReport(raw: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^([A-Z][A-Z0-9 _-]+?):\s*(.+)$/);
    if (match) {
      fields[match[1].trim().toUpperCase()] = match[2].trim();
    }
  }
  return fields;
}

function parseHitsFromReport(raw: string): FileHit[] {
  const hits: FileHit[] = [];
  let inHitList = false;

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^FILE HIT LIST:/i.test(line)) {
      inHitList = true;
      continue;
    }
    if (!inHitList) {
      continue;
    }
    if (!line || /^={3,}/.test(line) || /^-+$/.test(line)) {
      if (hits.length > 0 && /^={3,}/.test(line)) {
        break;
      }
      continue;
    }

    const hitMatch = line.match(/^(\{[A-Z0-9_]+\})?([^\s:]+)\s*:\s*(.+?)(?:\s*=>\s*(.+))?$/);
    if (hitMatch) {
      const engine = hitMatch[1] ? hitMatch[1].replace(/[{}]/g, '') : 'SIG';
      hits.push({
        engine,
        signature: hitMatch[2].trim(),
        filePath: hitMatch[3].trim(),
        quarantinePath: hitMatch[4] ? hitMatch[4].trim() : null,
        rawLine: line,
      });
    } else {
      hits.push({
        engine: 'RAW',
        signature: 'Unparsed hit entry',
        filePath: line,
        quarantinePath: null,
        rawLine: line,
      });
    }
  }

  return hits;
}

function parseSessionReportFile(scanId: string, fullPath: string, includeDetails: boolean): ScanReportDetail | null {
  try {
    const stat = fs.statSync(fullPath);
    const raw = fs.readFileSync(fullPath, 'utf8');
    if (raw.startsWith('#LMD:v1\t')) {
      const [header, ...lines] = raw.split(/\r?\n/);
      const fields = header.split('\t');
      if (fields.length < 13 || fields[2] !== scanId) return null;
      const hits: FileHit[] = includeDetails
        ? lines.filter((line) => line && !line.startsWith('#')).map((line) => {
            const [signature, filePath, quarantinePath, engine] = line.split('\t');
            return {
              engine: engine || 'SIG',
              signature,
              filePath: filePath || '',
              quarantinePath: quarantinePath && quarantinePath !== '-' ? quarantinePath : null,
              rawLine: line,
            };
          })
        : [];
      return {
        scanId,
        host: fields[3] || os.hostname(),
        targetPath: fields[4] || 'Not recorded',
        scanRange: fields[5] && fields[5] !== '-' ? fields[5] : null,
        startedAt: fields[6] && fields[6] !== '-' ? fields[6] : stat.birthtime.toISOString(),
        completedAt: fields[7] && fields[7] !== '-' ? fields[7] : stat.mtime.toISOString(),
        totalFiles: Number.parseInt(fields[10], 10) || 0,
        totalHits: Number.parseInt(fields[11], 10) || 0,
        totalCleaned: Number.parseInt(fields[12], 10) || 0,
        fileSizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        hits,
        rawReport: includeDetails ? raw : '',
      };
    }
    const kv = parseKeyValuesFromReport(raw);
    const totalFiles = Number.parseInt(kv['TOTAL FILES'] || '0', 10) || 0;
    const totalHits = Number.parseInt(kv['TOTAL HITS'] || '0', 10) || 0;
    const totalCleaned = Number.parseInt(kv['TOTAL CLEANED'] || '0', 10) || 0;

    return {
      scanId: kv['SCANID'] || scanId,
      host: kv['HOST'] || os.hostname(),
      startedAt: kv['STARTED'] || stat.birthtime.toISOString(),
      completedAt: kv['COMPLETED'] || stat.mtime.toISOString(),
      targetPath: kv['PATH'] || kv['SCAN PATH'] || 'Not recorded',
      scanRange: kv['SCAN RANGE'] || null,
      totalFiles,
      totalHits,
      totalCleaned,
      fileSizeBytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      hits: includeDetails ? parseHitsFromReport(raw) : [],
      rawReport: includeDetails ? raw : '',
    };
  } catch {
    return null;
  }
}

function parseEventLogLine(rawLine: string): EventLogEntry {
  const match = rawLine.match(
    /^([A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})\s+(\S+)\s+(maldet\(\d+\)|[^\s:]+):\s*(?:\{([a-zA-Z0-9_-]+)\}\s*)?(.*)$/,
  );

  if (!match) {
    return {
      timestamp: '',
      host: '',
      proc: '',
      tag: 'other',
      message: rawLine,
      raw: rawLine,
    };
  }

  return {
    timestamp: match[1],
    host: match[2],
    proc: match[3],
    tag: (match[4] || 'other').toLowerCase(),
    message: match[5],
    raw: rawLine,
  };
}

function readTailOfFile(filePath: string, maxBytes: number): string {
  const stat = fs.statSync(filePath);
  const start = Math.max(0, stat.size - maxBytes);
  const length = stat.size - start;
  if (length <= 0) {
    return '';
  }

  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.alloc(length);
    fs.readSync(fd, buffer, 0, length, start);
    const text = buffer.toString('utf8');
    // Drop possibly partial first line when reading from an offset
    if (start > 0) {
      const firstNewline = text.indexOf('\n');
      return firstNewline >= 0 ? text.slice(firstNewline + 1) : text;
    }
    return text;
  } finally {
    fs.closeSync(fd);
  }
}

// Express application setup.
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

// Minimal security headers suitable for iframe embedding in preview.
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Authentication routes
app.get('/api/auth/status', (req, res) => {
  const mode = getAuthMode();
  const session = getValidSession(req);
  const status: AuthStatus = {
    configured: mode !== 'setup_required',
    mode,
    authenticated: session !== null,
  };
  res.json(status);
});

app.post('/api/auth/setup', (req, res) => {
  if (getAuthMode() !== 'setup_required') {
    res.status(409).json({ error: 'Admin passcode is already configured.' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 8) {
    res.status(400).json({ error: 'Choose a passcode of at least 8 characters.' });
    return;
  }
  if (password.length > 256) {
    res.status(400).json({ error: 'Passcode is too long.' });
    return;
  }

  // Atomic claim in single-threaded Node.js loop
  if (getAuthMode() !== 'setup_required') {
    res.status(409).json({ error: 'Admin passcode is already configured.' });
    return;
  }

  claimedCredential = hashPassword(password);
  const token = createSession('claimed');
  res.status(201).json({
    token,
    mode: 'claimed',
  });
});

app.post('/api/auth/login', (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkLoginRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many sign-in attempts. Wait a minute and try again.' });
    return;
  }

  const mode = getAuthMode();
  if (mode === 'setup_required') {
    res.status(400).json({ error: 'Complete first-run admin setup before signing in.' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!password) {
    res.status(400).json({ error: 'Enter the admin passcode.' });
    return;
  }

  const envPasscode = getEnvPasscode();
  const valid =
    envPasscode.length > 0
      ? verifyPasswordAgainstEnv(password, envPasscode)
      : claimedCredential !== null && verifyPasswordAgainstStored(password, claimedCredential);

  if (!valid) {
    res.status(401).json({ error: 'Invalid admin passcode.' });
    return;
  }

  clearLoginRateLimit(clientIp);
  const token = createSession(mode);
  res.json({ token, mode });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    sessions.delete(token);
  }
  res.json({ ok: true });
});

// Protected API routes
app.get('/api/environment', requireAuth, async (_req, res) => {
  const env = await detectHostEnvironment();
  res.json(env);
});

app.post('/api/scans/validate', requireAuth, (req, res) => {
  const result = validateScanPayload(req.body);
  if (!result.ok) {
    res.status(400).json({ ok: false, error: result.error });
    return;
  }
  const payload = { ...result.payload, background: false };
  res.json({
    ok: true,
    args: buildMaldetArgs(payload),
    commandPreview: buildCommandPreview(payload, 'maldet', false),
    existsOnHost: fs.existsSync(result.payload.targetPath),
  });
});

async function getExternalScanProcesses(): Promise<ExternalScanProcess[]> {
  try {
    const { stdout } = await execFileAsync(
      'pgrep',
      ['-a', '-f', 'maldet.*(-a|-r|--scan-all|--scan-recent)'],
      { timeout: 2000, windowsHide: true },
    );
    const ownPid = activeProcess?.pid ?? null;
    const results: ExternalScanProcess[] = [];

    for (const rawLine of stdout.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.includes('pgrep') || line.includes('server.ts')) continue;
      const match = line.match(/^(\d+)\s+(.+)$/);
      if (!match) continue;
      const pid = Number.parseInt(match[1], 10);
      if (pid === ownPid) continue;
      if (ownPid !== null && process.platform === 'linux') {
        try {
          if (isLiveGroupMember(pid, ownPid)) continue;
        } catch (err) {
          console.error(`Unable to identify scan process ${pid}:`, err);
        }
      }
      results.push({ pid, command: match[2].slice(0, 240) });
    }
    return results.slice(0, 10);
  } catch {
    return [];
  }
}

app.get('/api/scans/active', requireAuth, async (_req, res) => {
  const [externalScans, monitorProcs] = await Promise.all([
    getExternalScanProcesses(),
    getMonitorProcesses(),
  ]);
  const response: ActiveScansResponse = {
    active: activeJob,
    history: jobHistory,
    externalScans,
    monitorRunning: monitorProcs.running,
  };
  res.json(response);
});

app.post('/api/scans', requireAuth, async (req, res) => {
  const validation = validateScanPayload(req.body);
  if (!validation.ok) {
    res.status(400).json({ error: validation.error });
    return;
  }

  const payload = { ...validation.payload, background: false };
  if (activeProcess !== null && activeJob?.status === 'running') {
    res.status(409).json({ error: 'A scan is already running. Wait for it to finish or stop it first.' });
    return;
  }

  const maldetBin = await resolveMaldetBinary();
  if (activeProcess !== null && activeJob?.status === 'running') {
    res.status(409).json({ error: 'A scan is already running. Wait for it to finish or stop it first.' });
    return;
  }
  if (!maldetBin) {
    res.status(503).json({
      error: 'Linux Malware Detect (maldet) is not installed on this host. Review the Ubuntu Setup guide to install it.',
      code: 'MALDET_NOT_INSTALLED',
      commandPreview: buildCommandPreview(payload, 'maldet', false),
    });
    return;
  }

  try {
    const stat = fs.statSync(payload.targetPath);
    if (!stat.isDirectory() && !stat.isFile()) {
      res.status(400).json({ error: 'Target path must be a readable file or directory.' });
      return;
    }
  } catch {
    res.status(400).json({ error: `Target path does not exist or cannot be accessed: ${payload.targetPath}` });
    return;
  }

  const args = buildMaldetArgs(payload);
  const jobId = crypto.randomUUID();
  const job: ScanJob = {
    id: jobId,
    pid: null,
    mode: payload.mode,
    targetPath: payload.targetPath,
    recentDays: payload.mode === 'recent' ? payload.recentDays : null,
    background: payload.background,
    commandPreview: buildCommandPreview(payload, maldetBin, false),
    args,
    startedAt: new Date().toISOString(),
    completedAt: null,
    status: 'running',
    stopRequested: false,
    exitCode: null,
    detectedScanId: null,
    stdoutTail: [],
    stderrTail: [],
    errorMessage: null,
  };

  activeJob = job;

  try {
    const child = spawn(maldetBin, args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform === 'linux',
      windowsHide: true,
    });

    activeProcess = child;
    job.pid = child.pid ?? null;

    child.stdout?.on('data', (chunk: Buffer) => {
      pushTail(job.stdoutTail, chunk);
      const foundId = detectScanIdFromLines(job.stdoutTail);
      if (foundId) {
        job.detectedScanId = foundId;
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      pushTail(job.stderrTail, chunk);
      const foundId = detectScanIdFromLines(job.stderrTail);
      if (foundId) {
        job.detectedScanId = foundId;
      }
    });

    child.on('error', (err) => {
      finishScan(child, job, null, err.message);
    });

    child.on('close', (code) => {
      if (stopState?.process === child) {
        stopState.childClosed = true;
        stopState.exitCode = code;
        checkStoppingGroup(stopState);
      } else {
        finishScan(child, job, code);
      }
    });

    res.status(202).json({ job });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to start maldet process.';
    job.status = 'failed';
    job.errorMessage = message;
    job.completedAt = new Date().toISOString();
    activeProcess = null;
    recordCompletedJob(job);
    res.status(500).json({ error: message });
  }
});

app.post('/api/scans/:id/stop', requireAuth, (req, res) => {
  const { id } = req.params;
  if (!activeJob || activeJob.id !== id || activeJob.status !== 'running' || !activeProcess) {
    res.status(404).json({ error: 'No running scan matches that job ID.' });
    return;
  }

  const proc = activeProcess;
  const job = activeJob;
  if (job.stopRequested) {
    res.status(409).json({ error: 'This scan is already stopping.' });
    return;
  }
  if (!proc.pid || proc.exitCode !== null || proc.signalCode !== null) {
    res.status(409).json({ error: 'The scan process has already exited.' });
    return;
  }

  try {
    let members: ProcessIdentity[] = [];
    if (process.platform === 'linux') {
      members = listLiveGroupMembers(proc.pid);
      if (!members.some((member) => member.pid === proc.pid)) {
        res.status(409).json({ error: 'The scan process has already exited.' });
        return;
      }
      process.kill(-proc.pid, 'SIGTERM');
    } else {
      if (!proc.kill('SIGTERM')) throw new Error('The scan process could not be signaled.');
    }
    job.stopRequested = true;
    job.errorMessage = null;
    if (process.platform === 'linux') {
      const state: StopState = {
        process: proc, job, groupId: proc.pid, members,
        childClosed: false, exitCode: null, poller: null, escalation: null, deadline: null,
      };
      stopState = state;
      state.poller = setInterval(() => checkStoppingGroup(state), 250);
      state.poller.unref();
      state.escalation = setTimeout(() => {
        if (stopState !== state) return;
        const remaining = checkStoppingGroup(state);
        if (stopState !== state) return;
        try {
          if (remaining.length > 0) process.kill(-state.groupId, 'SIGKILL');
        } catch (err) {
          if (!(err instanceof Error && 'code' in err && err.code === 'ESRCH')) {
            const message = err instanceof Error ? err.message : 'Unknown error';
            finishScan(proc, job, state.exitCode, `Unable to force-stop scan: ${message}`);
            return;
          }
        }
        state.deadline = setTimeout(() => {
          if (stopState === state) {
            finishScan(proc, job, state.exitCode, 'Unable to confirm that the scan and its subprocesses stopped.');
          }
        }, 5000);
        state.deadline.unref();
      }, 5000);
      state.escalation.unref();
    } else {
      stopTimer = setTimeout(() => {
        stopTimer = null;
        if (activeProcess === proc && proc.exitCode === null && proc.signalCode === null) {
          try {
            if (!proc.kill('SIGKILL')) throw new Error('The scan process could not be force-stopped.');
          } catch (err) {
            const message = err instanceof Error ? err.message : 'Unknown error';
            job.stopRequested = false;
            job.errorMessage = `Unable to force-stop scan: ${message}`;
            console.error(job.errorMessage);
          }
        }
      }, 5000);
      stopTimer.unref();
    }
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ESRCH') {
      res.status(409).json({ error: 'The scan process has already exited.' });
      return;
    }
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: `Unable to stop scan: ${message}` });
    return;
  }

  res.status(202).json({ job });
});

app.get('/api/reports', requireAuth, (_req, res) => {
  if (!isReadableDir(SESS_DIR)) {
    const response: ReportsResponse = {
      available: false,
      sessDir: SESS_DIR,
      reports: [],
      message: `Session report directory (${SESS_DIR}) is not present or not readable on this host.`,
    };
    res.json(response);
    return;
  }

  const files = listSessionFilenames();
  const resolvedSessDir = path.resolve(SESS_DIR);
  const summaries: ScanReportSummary[] = [];

  for (const name of files) {
    const scanId = name.slice(name.startsWith('session.tsv.') ? 'session.tsv.'.length : 'session.'.length);
    const fullPath = path.resolve(resolvedSessDir, name);
    if (!fullPath.startsWith(resolvedSessDir + path.sep)) {
      continue;
    }
    const parsed = parseSessionReportFile(scanId, fullPath, false);
    if (parsed) {
      const { hits: _hits, rawReport: _raw, ...summary } = parsed;
      summaries.push(summary);
    }
  }

  summaries.sort((a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime());

  const response: ReportsResponse = {
    available: true,
    sessDir: SESS_DIR,
    reports: summaries,
  };
  res.json(response);
});

app.get('/api/reports/:scanId', requireAuth, (req, res) => {
  const { scanId } = req.params;
  if (!SCAN_ID_REGEX.test(scanId)) {
    res.status(400).json({ error: 'Invalid scan ID format.' });
    return;
  }

  if (!isReadableDir(SESS_DIR)) {
    res.status(404).json({ error: `Session report directory (${SESS_DIR}) is unavailable.` });
    return;
  }

  const resolvedSessDir = path.resolve(SESS_DIR);
  const tsvFile = path.resolve(resolvedSessDir, `session.tsv.${scanId}`);
  const targetFile = isReadableFile(tsvFile)
    ? tsvFile
    : path.resolve(resolvedSessDir, `session.${scanId}`);
  if (!targetFile.startsWith(resolvedSessDir + path.sep)) {
    res.status(400).json({ error: 'Invalid report path.' });
    return;
  }

  if (!isReadableFile(targetFile)) {
    res.status(404).json({ error: `Scan report ${scanId} was not found.` });
    return;
  }

  const detail = parseSessionReportFile(scanId, targetFile, true);
  if (!detail) {
    res.status(500).json({ error: 'Unable to parse the requested scan report.' });
    return;
  }

  res.json(detail);
});

app.post('/api/reports/:scanId/action', requireAuth, async (req, res) => {
  const { scanId } = req.params;
  if (!SCAN_ID_REGEX.test(scanId)) {
    res.status(400).json({ error: 'Invalid scan ID format.' });
    return;
  }

  const rawAction = req.body?.action;
  const actionMap: Record<ReportRemediationAction, string> = {
    quarantine: '--quarantine',
    clean: '--clean',
    restore: '--restore',
  };

  if (rawAction !== 'quarantine' && rawAction !== 'clean' && rawAction !== 'restore') {
    res.status(400).json({ error: 'Action must be "quarantine", "clean", or "restore".' });
    return;
  }

  const action: ReportRemediationAction = rawAction;
  const flag = actionMap[action];
  const commandPreview = `sudo maldet ${flag} ${scanId}`;

  const maldetBin = await resolveMaldetBinary();
  if (!maldetBin) {
    res.status(503).json({
      error: `Linux Malware Detect (maldet) is not installed on this host. Run "${commandPreview}" via SSH on your Ubuntu server.`,
      code: 'MALDET_NOT_INSTALLED',
      commandPreview,
    });
    return;
  }

  try {
    const { stdout, stderr } = await execFileAsync(maldetBin, [flag, scanId], {
      timeout: 120000,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    });
    const result: CommandActionResult = {
      ok: true,
      action,
      commandPreview: `${maldetBin} ${flag} ${scanId}`,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
    };
    res.json(result);
  } catch (err) {
    const execErr = err as { message?: string; stdout?: string; stderr?: string };
    res.status(500).json({
      error: execErr.stderr?.trim() || execErr.message || `Failed to run maldet ${flag} ${scanId}.`,
      commandPreview: `${maldetBin} ${flag} ${scanId}`,
    });
  }
});

app.get('/api/quarantine', requireAuth, (_req, res) => {
  if (!isReadableDir(QUARANTINE_DIR)) {
    const response: QuarantineResponse = {
      available: false,
      quarantineDir: QUARANTINE_DIR,
      items: [],
      message: `Quarantine directory (${QUARANTINE_DIR}) is not present or not readable on this host.`,
    };
    res.json(response);
    return;
  }

  const resolvedDir = path.resolve(QUARANTINE_DIR);
  const filenames = listQuarantineFilenames();
  const items: QuarantineItem[] = [];

  for (const filename of filenames) {
    const fullPath = path.resolve(resolvedDir, filename);
    if (!fullPath.startsWith(resolvedDir + path.sep)) {
      continue;
    }
    try {
      const lstat = fs.lstatSync(fullPath);
      if (!lstat.isFile()) continue;

      const infoPath = path.resolve(resolvedDir, `${filename}.info`);
      const info = infoPath.startsWith(resolvedDir + path.sep)
        ? parseQuarantineInfoFile(infoPath)
        : null;

      items.push({
        filename,
        quarantinePath: fullPath,
        hasInfo: info !== null,
        originalPath: info?.originalPath ?? null,
        owner: info?.owner ?? null,
        group: info?.group ?? null,
        mode: info?.mode ?? null,
        sizeBytes: info?.sizeBytes ?? lstat.size,
        md5: info?.md5 ?? null,
        modifiedAt: lstat.mtime.toISOString(),
      });
    } catch {
      // Skip files that disappeared or cannot be stat'd
    }
  }

  items.sort((a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime());

  const response: QuarantineResponse = {
    available: true,
    quarantineDir: QUARANTINE_DIR,
    items,
  };
  res.json(response);
});

app.post('/api/quarantine/restore', requireAuth, async (req, res) => {
  const check = validateQuarantineFilename(req.body?.filename);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }

  const commandPreview = `sudo maldet --restore ${check.fullPath}`;
  const maldetBin = await resolveMaldetBinary();
  if (!maldetBin) {
    res.status(503).json({
      error: `Linux Malware Detect (maldet) is not installed on this host. Run "${commandPreview}" via SSH on your Ubuntu server.`,
      code: 'MALDET_NOT_INSTALLED',
      commandPreview,
    });
    return;
  }

  try {
    const lstat = fs.lstatSync(check.fullPath);
    if (!lstat.isFile()) {
      res.status(400).json({ error: 'Selected quarantine entry is not a regular file.' });
      return;
    }
  } catch {
    res.status(404).json({ error: 'Quarantined file was not found.' });
    return;
  }

  try {
    const { stdout, stderr } = await execFileAsync(maldetBin, ['--restore', check.fullPath], {
      timeout: 60000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    const result: CommandActionResult = {
      ok: true,
      action: 'restore',
      commandPreview: `${maldetBin} --restore ${check.fullPath}`,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
    };
    res.json(result);
  } catch (err) {
    const execErr = err as { message?: string; stderr?: string };
    res.status(500).json({
      error: execErr.stderr?.trim() || execErr.message || 'Failed to restore quarantined file.',
      commandPreview: `${maldetBin} --restore ${check.fullPath}`,
    });
  }
});

app.delete('/api/quarantine/:filename', requireAuth, (req, res) => {
  const check = validateQuarantineFilename(req.params.filename);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }

  if (!isReadableDir(QUARANTINE_DIR)) {
    res.status(404).json({ error: `Quarantine directory (${QUARANTINE_DIR}) is unavailable.` });
    return;
  }

  try {
    const lstat = fs.lstatSync(check.fullPath);
    if (!lstat.isFile()) {
      res.status(400).json({ error: 'Refusing to delete a non-regular file or symlink.' });
      return;
    }
  } catch {
    res.status(404).json({ error: 'Quarantined file was not found.' });
    return;
  }

  const resolvedDir = path.resolve(QUARANTINE_DIR);
  const infoPath = path.resolve(resolvedDir, `${check.filename}.info`);

  try {
    fs.unlinkSync(check.fullPath);
    if (infoPath.startsWith(resolvedDir + path.sep) && fs.existsSync(infoPath)) {
      const infoStat = fs.lstatSync(infoPath);
      if (infoStat.isFile()) {
        fs.unlinkSync(infoPath);
      }
    }
    res.json({ ok: true, deleted: check.filename });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to permanently delete quarantined file.',
    });
  }
});

app.post('/api/quarantine/purge', requireAuth, async (req, res) => {
  if (req.body?.confirm !== 'PURGE') {
    res.status(400).json({ error: 'Type PURGE to confirm clearing quarantine, logs, and temp cache.' });
    return;
  }

  const commandPreview = 'sudo maldet --purge';
  const maldetBin = await resolveMaldetBinary();
  if (!maldetBin) {
    res.status(503).json({
      error: `Linux Malware Detect (maldet) is not installed on this host. Run "${commandPreview}" via SSH on your Ubuntu server.`,
      code: 'MALDET_NOT_INSTALLED',
      commandPreview,
    });
    return;
  }

  try {
    const { stdout, stderr } = await execFileAsync(maldetBin, ['--purge'], {
      timeout: 60000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    const result: CommandActionResult = {
      ok: true,
      action: 'purge',
      commandPreview: `${maldetBin} --purge`,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
    };
    res.json(result);
  } catch (err) {
    const execErr = err as { message?: string; stderr?: string };
    res.status(500).json({
      error: execErr.stderr?.trim() || execErr.message || 'Failed to purge maldet data.',
      commandPreview: `${maldetBin} --purge`,
    });
  }
});

// Real-time inotify monitor routes
app.get('/api/monitor/status', requireAuth, async (_req, res) => {
  const [maldetBin, inotifyBin, procs] = await Promise.all([
    resolveMaldetBinary(),
    findBinaryOnPath('inotifywait'),
    getMonitorProcesses(),
  ]);
  const conf = readConfValues(CONF_PATH);
  const sigs = readSigMetadata();

  const response: MonitorStatusResponse = {
    maldetAvailable: maldetBin !== null,
    inotifyAvailable: inotifyBin !== null,
    running: procs.running,
    pids: procs.pids,
    commandLines: procs.commandLines,
    defaultMonitorMode: conf.default_monitor_mode || null,
    sigsDir: SIGS_DIR,
    sigVersion: sigs.sigVersion,
    sigUpdatedAt: sigs.sigUpdatedAt,
    sigFileCount: sigs.sigFileCount,
  };
  res.json(response);
});

app.post('/api/monitor/start', requireAuth, async (req, res) => {
  const mode = req.body?.mode === 'paths' ? 'paths' : req.body?.mode === 'users' ? 'users' : null;
  if (!mode) {
    res.status(400).json({ error: 'Monitor mode must be "users" or "paths".' });
    return;
  }

  let targetArg = 'users';
  if (mode === 'paths') {
    const rawPaths = typeof req.body?.paths === 'string' ? req.body.paths : '';
    const list = rawPaths
      .split(',')
      .map((entry: string) => entry.trim())
      .filter(Boolean);
    if (list.length === 0) {
      res.status(400).json({ error: 'Enter at least one directory path to monitor.' });
      return;
    }
    const validated: string[] = [];
    for (const candidate of list) {
      const check = validateScanTargetPath(candidate);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      validated.push(check.path);
    }
    targetArg = validated.join(',');
  }

  const commandPreview = `sudo maldet --monitor ${targetArg}`;
  const maldetBin = await resolveMaldetBinary();
  if (!maldetBin) {
    res.status(503).json({
      error: `Linux Malware Detect (maldet) is not installed on this host. Run "${commandPreview}" via SSH.`,
      code: 'MALDET_NOT_INSTALLED',
      commandPreview,
    });
    return;
  }

  try {
    const { stdout, stderr } = await execFileAsync(maldetBin, ['--monitor', targetArg], {
      timeout: 30000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    const result: CommandActionResult = {
      ok: true,
      action: 'monitor_start',
      commandPreview: `${maldetBin} --monitor ${targetArg}`,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
    };
    res.json(result);
  } catch (err) {
    const execErr = err as { message?: string; stderr?: string };
    res.status(500).json({
      error: execErr.stderr?.trim() || execErr.message || 'Failed to start maldet monitor mode.',
      commandPreview: `${maldetBin} --monitor ${targetArg}`,
    });
  }
});

app.post('/api/monitor/reload', requireAuth, async (_req, res) => {
  const commandPreview = 'sudo maldet --monitor reload';
  const maldetBin = await resolveMaldetBinary();
  if (!maldetBin) {
    res.status(503).json({
      error: `Linux Malware Detect (maldet) is not installed on this host. Run "${commandPreview}" via SSH.`,
      code: 'MALDET_NOT_INSTALLED',
      commandPreview,
    });
    return;
  }

  try {
    const { stdout, stderr } = await execFileAsync(maldetBin, ['--monitor', 'reload'], {
      timeout: 30000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    res.json({
      ok: true,
      action: 'monitor_reload',
      commandPreview: `${maldetBin} --monitor reload`,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
    } satisfies CommandActionResult);
  } catch (err) {
    const execErr = err as { message?: string; stderr?: string };
    res.status(500).json({
      error: execErr.stderr?.trim() || execErr.message || 'Failed to reload maldet monitor.',
      commandPreview: `${maldetBin} --monitor reload`,
    });
  }
});

app.post('/api/monitor/stop', requireAuth, async (_req, res) => {
  const commandPreview = 'sudo maldet --kill-monitor';
  const maldetBin = await resolveMaldetBinary();
  if (!maldetBin) {
    res.status(503).json({
      error: `Linux Malware Detect (maldet) is not installed on this host. Run "${commandPreview}" via SSH.`,
      code: 'MALDET_NOT_INSTALLED',
      commandPreview,
    });
    return;
  }

  try {
    const { stdout, stderr } = await execFileAsync(maldetBin, ['--kill-monitor'], {
      timeout: 30000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    res.json({
      ok: true,
      action: 'monitor_stop',
      commandPreview: `${maldetBin} --kill-monitor`,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
    } satisfies CommandActionResult);
  } catch (err) {
    const execErr = err as { message?: string; stderr?: string };
    res.status(500).json({
      error: execErr.stderr?.trim() || execErr.message || 'Failed to stop maldet monitor.',
      commandPreview: `${maldetBin} --kill-monitor`,
    });
  }
});

// Signature and version update route
app.post('/api/updates/run', requireAuth, async (req, res) => {
  const target = req.body?.target === 'sigs' ? 'sigs' : req.body?.target === 'ver' ? 'ver' : null;
  if (!target) {
    res.status(400).json({ error: 'Update target must be "sigs" or "ver".' });
    return;
  }

  const flag = target === 'sigs' ? '--update-sigs' : '--update-ver';
  const commandPreview = `sudo maldet ${flag}`;
  const maldetBin = await resolveMaldetBinary();
  if (!maldetBin) {
    res.status(503).json({
      error: `Linux Malware Detect (maldet) is not installed on this host. Run "${commandPreview}" via SSH.`,
      code: 'MALDET_NOT_INSTALLED',
      commandPreview,
    });
    return;
  }

  try {
    const { stdout, stderr } = await execFileAsync(maldetBin, [flag], {
      timeout: 120000,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    });
    res.json({
      ok: true,
      action: `update_${target}`,
      commandPreview: `${maldetBin} ${flag}`,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
    } satisfies CommandActionResult);
  } catch (err) {
    const execErr = err as { message?: string; stderr?: string };
    res.status(500).json({
      error: execErr.stderr?.trim() || execErr.message || `Failed to run maldet ${flag}.`,
      commandPreview: `${maldetBin} ${flag}`,
    });
  }
});

// Sample submission (--checkout)
app.post('/api/checkout', requireAuth, async (req, res) => {
  if (req.body?.confirm !== 'SUBMIT') {
    res.status(400).json({ error: 'Confirm sample submission to rfxn.com before uploading.' });
    return;
  }

  const rawPath = typeof req.body?.filePath === 'string' ? req.body.filePath.trim() : '';
  if (!rawPath || !rawPath.startsWith('/')) {
    res.status(400).json({ error: 'Enter an absolute file path starting with /.' });
    return;
  }

  const resolvedQuarantineDir = path.resolve(QUARANTINE_DIR);
  const resolvedCandidate = path.resolve(rawPath);
  const insideQuarantine = resolvedCandidate.startsWith(resolvedQuarantineDir + path.sep);

  let validatedPath: string;
  if (insideQuarantine) {
    const qName = path.basename(resolvedCandidate);
    const qCheck = validateQuarantineFilename(qName);
    if (!qCheck.ok || qCheck.fullPath !== resolvedCandidate) {
      res.status(400).json({ error: 'Invalid quarantined sample file path.' });
      return;
    }
    validatedPath = qCheck.fullPath;
  } else {
    const pCheck = validateScanTargetPath(resolvedCandidate);
    if (!pCheck.ok) {
      res.status(400).json({ error: pCheck.error });
      return;
    }
    validatedPath = pCheck.path;
  }

  const commandPreview = `sudo maldet --checkout ${validatedPath}`;
  const maldetBin = await resolveMaldetBinary();
  if (!maldetBin) {
    res.status(503).json({
      error: `Linux Malware Detect (maldet) is not installed on this host. Run "${commandPreview}" via SSH.`,
      code: 'MALDET_NOT_INSTALLED',
      commandPreview,
    });
    return;
  }

  try {
    const stat = fs.lstatSync(validatedPath);
    if (!stat.isFile()) {
      res.status(400).json({ error: 'Sample path must point to a regular file.' });
      return;
    }
  } catch {
    res.status(404).json({ error: 'Sample file was not found on this host.' });
    return;
  }

  try {
    const { stdout, stderr } = await execFileAsync(maldetBin, ['--checkout', validatedPath], {
      timeout: 60000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    res.json({
      ok: true,
      action: 'checkout',
      commandPreview: `${maldetBin} --checkout ${validatedPath}`,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
    } satisfies CommandActionResult);
  } catch (err) {
    const execErr = err as { message?: string; stderr?: string };
    res.status(500).json({
      error: execErr.stderr?.trim() || execErr.message || 'Failed to submit sample file.',
      commandPreview: `${maldetBin} --checkout ${validatedPath}`,
    });
  }
});

// Cron inspection & custom schedule writer
function readCronEntry(id: CronFileStatus['id'], label: string, filePath: string): CronFileStatus {
  const exists = fs.existsSync(filePath);
  const readable = exists && isReadableFile(filePath);
  let content = '';
  let modifiedAt: string | null = null;
  if (readable) {
    try {
      const stat = fs.statSync(filePath);
      content = fs.readFileSync(filePath, 'utf8').slice(0, 16384);
      modifiedAt = stat.mtime.toISOString();
    } catch {
      // Ignore read failure
    }
  }
  const writable = exists ? isWritableFile(filePath) : isWritableDir(path.dirname(filePath));
  return { id, label, path: filePath, exists, readable, writable, content, modifiedAt };
}

app.get('/api/cron', requireAuth, (_req, res) => {
  const files: CronFileStatus[] = [
    readCronEntry('daily', 'Daily Scan Script', CRON_DAILY_PATH),
    readCronEntry('sigup', 'Auto Signature Update', CRON_SIGUP_PATH),
    readCronEntry('custom', 'Custom Scheduled Scan', CRON_CUSTOM_PATH),
  ];
  const customCronWritable = files[2].writable;
  const response: CronStatusResponse = {
    files,
    customCronPath: CRON_CUSTOM_PATH,
    customCronWritable,
  };
  res.json(response);
});

app.put('/api/cron/custom', requireAuth, (req, res) => {
  const body = req.body ?? {};
  const minute = typeof body.minute === 'string' ? body.minute.trim() : '';
  const hour = typeof body.hour === 'string' ? body.hour.trim() : '';
  const dayOfMonth = typeof body.dayOfMonth === 'string' ? body.dayOfMonth.trim() : '';
  const month = typeof body.month === 'string' ? body.month.trim() : '';
  const dayOfWeek = typeof body.dayOfWeek === 'string' ? body.dayOfWeek.trim() : '';

  const fields = [minute, hour, dayOfMonth, month, dayOfWeek];
  if (fields.some((f) => !CRON_FIELD_REGEX.test(f))) {
    res.status(400).json({ error: 'Invalid cron schedule field syntax.' });
    return;
  }

  const scanCheck = validateScanPayload({
    mode: body.mode,
    targetPath: body.targetPath,
    recentDays: body.recentDays,
    background: true,
    useClamscan: body.useClamscan,
    useYara: body.useYara,
    alertOnly: body.alertOnly,
  });
  if (!scanCheck.ok) {
    res.status(400).json({ error: scanCheck.error });
    return;
  }

  const args = buildMaldetArgs(scanCheck.payload).join(' ');
  const content = [
    '# Managed by Maldet-Web-GUI — custom scheduled scan',
    'SHELL=/bin/sh',
    'PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin',
    `${minute} ${hour} ${dayOfMonth} ${month} ${dayOfWeek} root /usr/local/sbin/maldet ${args} >/dev/null 2>&1`,
    '',
  ].join('\n');

  const canWrite = fs.existsSync(CRON_CUSTOM_PATH)
    ? isWritableFile(CRON_CUSTOM_PATH)
    : isWritableDir(path.dirname(CRON_CUSTOM_PATH));

  if (!canWrite) {
    res.status(403).json({
      error: `Cannot write ${CRON_CUSTOM_PATH} with the current server permissions. Copy the generated entry and install it via sudo.`,
      content,
    });
    return;
  }

  try {
    fs.writeFileSync(CRON_CUSTOM_PATH, content, { encoding: 'utf8', mode: 0o644 });
    res.json({ ok: true, path: CRON_CUSTOM_PATH, content });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : `Failed to write ${CRON_CUSTOM_PATH}.`,
    });
  }
});

app.delete('/api/cron/custom', requireAuth, (_req, res) => {
  if (!fs.existsSync(CRON_CUSTOM_PATH)) {
    res.json({ ok: true });
    return;
  }
  if (!isWritableFile(CRON_CUSTOM_PATH) && !isWritableDir(path.dirname(CRON_CUSTOM_PATH))) {
    res.status(403).json({ error: `Insufficient permissions to remove ${CRON_CUSTOM_PATH}.` });
    return;
  }
  try {
    fs.unlinkSync(CRON_CUSTOM_PATH);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : `Failed to remove ${CRON_CUSTOM_PATH}.`,
    });
  }
});

// conf.maldet structured editor routes
app.get('/api/config', requireAuth, (_req, res) => {
  const readable = isReadableFile(CONF_PATH);
  const writable = readable && isWritableFile(CONF_PATH);
  const current = readable ? readConfValues(CONF_PATH) : {};

  const fields: ConfSettingField[] = CONF_SCHEMA.map((item) => ({
    key: item.key,
    label: item.label,
    group: item.group,
    description: item.description,
    type: item.type,
    value: current[item.key] ?? item.defaultValue,
    options: item.options,
    min: item.min,
    max: item.max,
  }));

  const response: ConfResponse = {
    available: readable,
    writable,
    confPath: CONF_PATH,
    fields,
    message: readable
      ? undefined
      : `Configuration file (${CONF_PATH}) is not present or not readable on this host.`,
  };
  res.json(response);
});

app.put('/api/config', requireAuth, (req, res) => {
  if (!isReadableFile(CONF_PATH)) {
    res.status(404).json({ error: `Configuration file (${CONF_PATH}) was not found on this host.` });
    return;
  }
  if (!isWritableFile(CONF_PATH)) {
    res.status(403).json({
      error: `Configuration file (${CONF_PATH}) is read-only for the server process. Edit via sudo on Ubuntu or adjust permissions.`,
    });
    return;
  }

  const incoming = req.body?.values;
  if (!incoming || typeof incoming !== 'object') {
    res.status(400).json({ error: 'Provide a key-value map of settings to update.' });
    return;
  }

  const sanitized: Record<string, string> = {};
  for (const item of CONF_SCHEMA) {
    if (Object.prototype.hasOwnProperty.call(incoming, item.key)) {
      const check = validateConfValue(item, (incoming as Record<string, unknown>)[item.key]);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      sanitized[item.key] = check.value;
    }
  }

  if (Object.keys(sanitized).length === 0) {
    res.status(400).json({ error: 'No recognized configuration settings were provided.' });
    return;
  }

  try {
    const existing = fs.readFileSync(CONF_PATH, 'utf8');
    const updated = updateConfContent(existing, sanitized);
    fs.writeFileSync(CONF_PATH, updated, 'utf8');

    const current = readConfValues(CONF_PATH);
    const fields: ConfSettingField[] = CONF_SCHEMA.map((item) => ({
      key: item.key,
      label: item.label,
      group: item.group,
      description: item.description,
      type: item.type,
      value: current[item.key] ?? item.defaultValue,
      options: item.options,
      min: item.min,
      max: item.max,
    }));

    res.json({
      available: true,
      writable: true,
      confPath: CONF_PATH,
      fields,
    } satisfies ConfResponse);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to save conf.maldet.',
    });
  }
});

// Ignore list editor routes
app.get('/api/ignores/:key', requireAuth, (req, res) => {
  const key = req.params.key as IgnoreListKey;
  if (!Object.prototype.hasOwnProperty.call(IGNORE_FILE_MAP, key)) {
    res.status(400).json({ error: 'Unsupported ignore list identifier.' });
    return;
  }

  const filePath = IGNORE_FILE_MAP[key];
  const readable = isReadableFile(filePath);
  const writable = readable && isWritableFile(filePath);
  let lines: string[] = [];

  if (readable) {
    try {
      lines = fs
        .readFileSync(filePath, 'utf8')
        .split(/\r?\n/)
        .map((line) => line.replace(/\r/g, ''));
      while (lines.length > 0 && lines[lines.length - 1] === '') {
        lines.pop();
      }
    } catch {
      // Leave empty
    }
  }

  const response: IgnoreListResponse = {
    key,
    path: filePath,
    available: readable,
    writable,
    lines,
    message: readable
      ? undefined
      : `Ignore list file (${filePath}) is not present or not readable on this host.`,
  };
  res.json(response);
});

app.put('/api/ignores/:key', requireAuth, (req, res) => {
  const key = req.params.key as IgnoreListKey;
  if (!Object.prototype.hasOwnProperty.call(IGNORE_FILE_MAP, key)) {
    res.status(400).json({ error: 'Unsupported ignore list identifier.' });
    return;
  }

  const filePath = IGNORE_FILE_MAP[key];
  if (!isReadableFile(filePath)) {
    res.status(404).json({ error: `Ignore list file (${filePath}) was not found on this host.` });
    return;
  }
  if (!isWritableFile(filePath)) {
    res.status(403).json({ error: `Ignore list file (${filePath}) is read-only for the server process.` });
    return;
  }

  const rawContent = typeof req.body?.content === 'string' ? req.body.content : '';
  if (rawContent.length > 128 * 1024) {
    res.status(400).json({ error: 'Ignore list content exceeds the 128 KB limit.' });
    return;
  }
  if (rawContent.includes('\0')) {
    res.status(400).json({ error: 'Ignore list contains invalid null characters.' });
    return;
  }

  const lines = rawContent
    .split(/\r?\n/)
    .map((line: string) => line.trim())
    .filter((line: string) => line.length > 0);

  try {
    fs.writeFileSync(filePath, lines.length > 0 ? `${lines.join('\n')}\n` : '', 'utf8');
    res.json({
      key,
      path: filePath,
      available: true,
      writable: true,
      lines,
    } satisfies IgnoreListResponse);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : `Unable to save ${filePath}.`,
    });
  }
});

app.get('/api/logs', requireAuth, (req, res) => {
  if (!isReadableFile(EVENT_LOG_PATH)) {
    const response: LogsResponse = {
      available: false,
      logPath: EVENT_LOG_PATH,
      entries: [],
      availableTags: [],
      message: `Event log (${EVENT_LOG_PATH}) is not present or not readable on this host.`,
    };
    res.json(response);
    return;
  }

  const tagFilter = typeof req.query.tag === 'string' ? req.query.tag.trim().toLowerCase() : 'all';
  const queryFilter = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const requestedLimit = Number.parseInt(String(req.query.limit || '200'), 10);
  const limit = Number.isFinite(requestedLimit) ? Math.max(10, Math.min(500, requestedLimit)) : 200;

  try {
    const rawTail = readTailOfFile(EVENT_LOG_PATH, MAX_LOG_READ_BYTES);
    const parsedEntries = rawTail
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map(parseEventLogLine);

    const tagSet = new Set<string>();
    for (const entry of parsedEntries) {
      if (entry.tag) {
        tagSet.add(entry.tag);
      }
    }

    const filtered = parsedEntries
      .filter((entry) => (tagFilter === 'all' || !tagFilter ? true : entry.tag === tagFilter))
      .filter((entry) => (queryFilter ? entry.raw.toLowerCase().includes(queryFilter) : true))
      .slice(-limit)
      .reverse();

    const response: LogsResponse = {
      available: true,
      logPath: EVENT_LOG_PATH,
      entries: filtered,
      availableTags: Array.from(tagSet).sort(),
    };
    res.json(response);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to read maldet event_log.',
    });
  }
});

// Unknown API route handler
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer(): Promise<void> {
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const HOST = process.env.HOST?.trim() || '0.0.0.0';
  app.listen(PORT, HOST, () => {
    console.log(`Maldet-Web-GUI server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Maldet-Web-GUI server:', err);
  process.exit(1);
});
