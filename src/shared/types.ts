export type ScanMode = 'all' | 'recent';

export type NavSection =
  | 'scan'
  | 'activity'
  | 'reports'
  | 'quarantine'
  | 'monitor'
  | 'cron'
  | 'config'
  | 'logs'
  | 'setup';

export interface AuthStatus {
  configured: boolean;
  mode: 'env' | 'claimed' | 'setup_required';
  authenticated: boolean;
}

export interface HostEnvironment {
  hostname: string;
  platform: string;
  isRoot: boolean;
  maldetAvailable: boolean;
  maldetPath: string | null;
  maldetVersion: string | null;
  baseDir: string;
  sessDir: string;
  quarantineDir: string;
  eventLogPath: string;
  clamscanAvailable: boolean;
  yaraAvailable: boolean;
  inotifyAvailable: boolean;
  sessReadable: boolean;
  logReadable: boolean;
  quarantineReadable: boolean;
  quarantineCount: number;
  confReadable: boolean;
  confWritable: boolean;
  allowedRoots: string[];
  existingRoots: string[];
  reportCount: number;
  activeJobRunning: boolean;
  checkedAt: string;
}

export interface ScanRequestPayload {
  mode: ScanMode;
  targetPath: string;
  recentDays: number;
  background: boolean;
  useClamscan: boolean;
  useYara: boolean;
  alertOnly: boolean;
}

export type JobStatus = 'running' | 'completed' | 'stopped' | 'failed';

export interface ScanJob {
  id: string;
  pid: number | null;
  mode: ScanMode;
  targetPath: string;
  recentDays: number | null;
  background: boolean;
  commandPreview: string;
  args: string[];
  startedAt: string;
  completedAt: string | null;
  status: JobStatus;
  stopRequested: boolean;
  exitCode: number | null;
  detectedScanId: string | null;
  stdoutTail: string[];
  stderrTail: string[];
  errorMessage: string | null;
}

export interface ExternalScanProcess {
  pid: number;
  command: string;
}

export interface ActiveScansResponse {
  active: ScanJob | null;
  history: ScanJob[];
  externalScans: ExternalScanProcess[];
  monitorRunning: boolean;
}

export interface FileHit {
  engine: string;
  signature: string;
  filePath: string;
  quarantinePath: string | null;
  rawLine: string;
}

export interface ScanReportSummary {
  scanId: string;
  host: string;
  startedAt: string;
  completedAt: string;
  targetPath: string;
  scanRange: string | null;
  totalFiles: number;
  totalHits: number;
  totalCleaned: number;
  fileSizeBytes: number;
  modifiedAt: string;
}

export interface ScanReportDetail extends ScanReportSummary {
  hits: FileHit[];
  rawReport: string;
}

export type ReportRemediationAction = 'quarantine' | 'clean' | 'restore';

export interface QuarantineItem {
  filename: string;
  quarantinePath: string;
  hasInfo: boolean;
  originalPath: string | null;
  owner: string | null;
  group: string | null;
  mode: string | null;
  sizeBytes: number;
  md5: string | null;
  modifiedAt: string;
}

export interface QuarantineResponse {
  available: boolean;
  quarantineDir: string;
  items: QuarantineItem[];
  message?: string;
}

export interface CommandActionResult {
  ok: boolean;
  action: string;
  commandPreview: string;
  stdout: string;
  stderr: string;
}

export interface MonitorStatusResponse {
  maldetAvailable: boolean;
  inotifyAvailable: boolean;
  running: boolean;
  pids: number[];
  commandLines: string[];
  defaultMonitorMode: string | null;
  sigsDir: string;
  sigVersion: string | null;
  sigUpdatedAt: string | null;
  sigFileCount: number;
}

export interface CronFileStatus {
  id: 'daily' | 'sigup' | 'custom';
  label: string;
  path: string;
  exists: boolean;
  readable: boolean;
  writable: boolean;
  content: string;
  modifiedAt: string | null;
}

export interface CronStatusResponse {
  files: CronFileStatus[];
  customCronPath: string;
  customCronWritable: boolean;
}

export interface CustomCronPayload {
  minute: string;
  hour: string;
  dayOfMonth: string;
  month: string;
  dayOfWeek: string;
  mode: ScanMode;
  targetPath: string;
  recentDays: number;
  alertOnly: boolean;
  useClamscan: boolean;
  useYara: boolean;
}

export type ConfFieldType = 'boolean' | 'number' | 'email' | 'text' | 'select';

export interface ConfSettingField {
  key: string;
  label: string;
  group: 'Alerts' | 'Scanning' | 'Quarantine' | 'Updates' | 'Monitor';
  description: string;
  type: ConfFieldType;
  value: string;
  options?: string[];
  min?: number;
  max?: number;
}

export interface ConfResponse {
  available: boolean;
  writable: boolean;
  confPath: string;
  fields: ConfSettingField[];
  message?: string;
}

export type IgnoreListKey = 'ignore_paths' | 'ignore_sigs' | 'ignore_inotify';

export interface IgnoreListResponse {
  key: IgnoreListKey;
  path: string;
  available: boolean;
  writable: boolean;
  lines: string[];
  message?: string;
}

export interface EventLogEntry {
  timestamp: string;
  host: string;
  proc: string;
  tag: string;
  message: string;
  raw: string;
}

export interface LogsResponse {
  available: boolean;
  logPath: string;
  entries: EventLogEntry[];
  availableTags: string[];
  message?: string;
}

export interface ReportsResponse {
  available: boolean;
  sessDir: string;
  reports: ScanReportSummary[];
  message?: string;
}
