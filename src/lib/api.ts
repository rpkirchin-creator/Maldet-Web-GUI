import type {
  ActiveScansResponse,
  AuthStatus,
  CommandActionResult,
  ConfResponse,
  CronStatusResponse,
  CustomCronPayload,
  HostEnvironment,
  IgnoreListKey,
  IgnoreListResponse,
  LogsResponse,
  MonitorStatusResponse,
  QuarantineResponse,
  ReportRemediationAction,
  ReportsResponse,
  ScanJob,
  ScanReportDetail,
  ScanRequestPayload,
} from '../shared/types.ts';

export class ApiError extends Error {
  status: number;
  code?: string;
  commandPreview?: string;

  constructor(message: string, status: number, code?: string, commandPreview?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.commandPreview = commandPreview;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token: string | null = null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  let data: Record<string, unknown> = {};
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: 'Server returned an unexpected response.' };
    }
  }

  if (!response.ok) {
    const errorMessage =
      typeof data.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}.`;
    throw new ApiError(
      errorMessage,
      response.status,
      typeof data.code === 'string' ? data.code : undefined,
      typeof data.commandPreview === 'string' ? data.commandPreview : undefined,
    );
  }

  return data as unknown as T;
}

export function fetchAuthStatus(token: string | null): Promise<AuthStatus> {
  return requestJson<AuthStatus>('/api/auth/status', { method: 'GET' }, token);
}

export function submitAdminSetup(password: string): Promise<{ token: string; mode: 'claimed' }> {
  return requestJson<{ token: string; mode: 'claimed' }>('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function submitAdminLogin(
  password: string,
): Promise<{ token: string; mode: 'env' | 'claimed' }> {
  return requestJson<{ token: string; mode: 'env' | 'claimed' }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function submitLogout(token: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token);
}

export function fetchEnvironment(token: string): Promise<HostEnvironment> {
  return requestJson<HostEnvironment>('/api/environment', { method: 'GET' }, token);
}

export function fetchActiveScans(token: string): Promise<ActiveScansResponse> {
  return requestJson<ActiveScansResponse>('/api/scans/active', { method: 'GET' }, token);
}

export function startScan(
  token: string,
  payload: ScanRequestPayload,
): Promise<{ job: ScanJob }> {
  return requestJson<{ job: ScanJob }>(
    '/api/scans',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export function stopScan(token: string, jobId: string): Promise<{ job: ScanJob }> {
  return requestJson<{ job: ScanJob }>(
    `/api/scans/${encodeURIComponent(jobId)}/stop`,
    { method: 'POST' },
    token,
  );
}

export function fetchReports(token: string): Promise<ReportsResponse> {
  return requestJson<ReportsResponse>('/api/reports', { method: 'GET' }, token);
}

export function fetchReportDetail(token: string, scanId: string): Promise<ScanReportDetail> {
  return requestJson<ScanReportDetail>(
    `/api/reports/${encodeURIComponent(scanId)}`,
    { method: 'GET' },
    token,
  );
}

export function runReportAction(
  token: string,
  scanId: string,
  action: ReportRemediationAction,
): Promise<CommandActionResult> {
  return requestJson<CommandActionResult>(
    `/api/reports/${encodeURIComponent(scanId)}/action`,
    {
      method: 'POST',
      body: JSON.stringify({ action }),
    },
    token,
  );
}

export function fetchQuarantine(token: string): Promise<QuarantineResponse> {
  return requestJson<QuarantineResponse>('/api/quarantine', { method: 'GET' }, token);
}

export function restoreQuarantineFile(
  token: string,
  filename: string,
): Promise<CommandActionResult> {
  return requestJson<CommandActionResult>(
    '/api/quarantine/restore',
    {
      method: 'POST',
      body: JSON.stringify({ filename }),
    },
    token,
  );
}

export function deleteQuarantineFile(
  token: string,
  filename: string,
): Promise<{ ok: boolean; deleted: string }> {
  return requestJson<{ ok: boolean; deleted: string }>(
    `/api/quarantine/${encodeURIComponent(filename)}`,
    { method: 'DELETE' },
    token,
  );
}

export function purgeQuarantine(token: string): Promise<CommandActionResult> {
  return requestJson<CommandActionResult>(
    '/api/quarantine/purge',
    {
      method: 'POST',
      body: JSON.stringify({ confirm: 'PURGE' }),
    },
    token,
  );
}

export function fetchMonitorStatus(token: string): Promise<MonitorStatusResponse> {
  return requestJson<MonitorStatusResponse>('/api/monitor/status', { method: 'GET' }, token);
}

export function startMonitor(
  token: string,
  payload: { mode: 'users' | 'paths'; paths?: string },
): Promise<CommandActionResult> {
  return requestJson<CommandActionResult>(
    '/api/monitor/start',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export function reloadMonitor(token: string): Promise<CommandActionResult> {
  return requestJson<CommandActionResult>('/api/monitor/reload', { method: 'POST' }, token);
}

export function stopMonitor(token: string): Promise<CommandActionResult> {
  return requestJson<CommandActionResult>('/api/monitor/stop', { method: 'POST' }, token);
}

export function runMaldetUpdate(
  token: string,
  target: 'sigs' | 'ver',
): Promise<CommandActionResult> {
  return requestJson<CommandActionResult>(
    '/api/updates/run',
    { method: 'POST', body: JSON.stringify({ target }) },
    token,
  );
}

export function submitCheckoutSample(
  token: string,
  filePath: string,
): Promise<CommandActionResult> {
  return requestJson<CommandActionResult>(
    '/api/checkout',
    { method: 'POST', body: JSON.stringify({ filePath, confirm: 'SUBMIT' }) },
    token,
  );
}

export function fetchCronStatus(token: string): Promise<CronStatusResponse> {
  return requestJson<CronStatusResponse>('/api/cron', { method: 'GET' }, token);
}

export function saveCustomCron(
  token: string,
  payload: CustomCronPayload,
): Promise<{ ok: boolean; path: string; content: string }> {
  return requestJson<{ ok: boolean; path: string; content: string }>(
    '/api/cron/custom',
    { method: 'PUT', body: JSON.stringify(payload) },
    token,
  );
}

export function deleteCustomCron(token: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/cron/custom', { method: 'DELETE' }, token);
}

export function fetchConfSettings(token: string): Promise<ConfResponse> {
  return requestJson<ConfResponse>('/api/config', { method: 'GET' }, token);
}

export function saveConfSettings(
  token: string,
  values: Record<string, string>,
): Promise<ConfResponse> {
  return requestJson<ConfResponse>(
    '/api/config',
    { method: 'PUT', body: JSON.stringify({ values }) },
    token,
  );
}

export function fetchIgnoreList(token: string, key: IgnoreListKey): Promise<IgnoreListResponse> {
  return requestJson<IgnoreListResponse>(
    `/api/ignores/${encodeURIComponent(key)}`,
    { method: 'GET' },
    token,
  );
}

export function saveIgnoreList(
  token: string,
  key: IgnoreListKey,
  content: string,
): Promise<IgnoreListResponse> {
  return requestJson<IgnoreListResponse>(
    `/api/ignores/${encodeURIComponent(key)}`,
    { method: 'PUT', body: JSON.stringify({ content }) },
    token,
  );
}

export function fetchLogs(
  token: string,
  options: { tag?: string; q?: string; limit?: number } = {},
): Promise<LogsResponse> {
  const params = new URLSearchParams();
  if (options.tag && options.tag !== 'all') {
    params.set('tag', options.tag);
  }
  if (options.q?.trim()) {
    params.set('q', options.q.trim());
  }
  if (options.limit) {
    params.set('limit', String(options.limit));
  }
  const qs = params.toString();
  return requestJson<LogsResponse>(
    `/api/logs${qs ? `?${qs}` : ''}`,
    { method: 'GET' },
    token,
  );
}
