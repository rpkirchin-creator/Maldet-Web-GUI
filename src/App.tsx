/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Loader2, Menu, Plus, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityView } from './components/ActivityView.tsx';
import { ConfigView } from './components/ConfigView.tsx';
import { CronView } from './components/CronView.tsx';
import { LogsView } from './components/LogsView.tsx';
import { MonitorUpdatesView } from './components/MonitorUpdatesView.tsx';
import { QuarantineView } from './components/QuarantineView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { ScanView } from './components/ScanView.tsx';
import { SetupView } from './components/SetupView.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { ToastStack, type ToastItem } from './components/ToastStack.tsx';
import { WelcomeModal } from './components/WelcomeModal.tsx';
import {
  deleteCustomCron,
  deleteQuarantineFile,
  fetchActiveScans,
  fetchConfSettings,
  fetchCronStatus,
  fetchEnvironment,
  fetchIgnoreList,
  fetchLogs,
  fetchMonitorStatus,
  fetchQuarantine,
  fetchReportDetail,
  fetchReports,
  purgeQuarantine,
  reloadMonitor,
  restoreQuarantineFile,
  runMaldetUpdate,
  runReportAction,
  saveConfSettings,
  saveCustomCron,
  saveIgnoreList,
  startMonitor,
  startScan,
  stopMonitor,
  stopScan,
  submitCheckoutSample,
} from './lib/api.ts';
import type {
  ConfResponse,
  CronStatusResponse,
  CustomCronPayload,
  ExternalScanProcess,
  HostEnvironment,
  IgnoreListKey,
  IgnoreListResponse,
  LogsResponse,
  MonitorStatusResponse,
  NavSection,
  QuarantineResponse,
  ReportRemediationAction,
  ReportsResponse,
  ScanJob,
  ScanReportDetail,
  ScanRequestPayload,
} from './shared/types.ts';

const NO_AUTH_TOKEN = '';

const SECTION_META: Record<NavSection, { title: string; subtitle: string }> = {
  scan: {
    title: 'Run Scan',
    subtitle: 'Configure on-demand (-a) or recent (-r) Linux Malware Detect scans.',
  },
  activity: {
    title: 'Active Scan',
    subtitle: 'Track running maldet execution, stdout/stderr output, and session jobs.',
  },
  reports: {
    title: 'Scan Reports',
    subtitle: 'Inspect completed reports parsed directly from /usr/local/maldetect/sess.',
  },
  quarantine: {
    title: 'Quarantine',
    subtitle: 'Review isolated files, restore false positives, delete threats, or purge caches.',
  },
  monitor: {
    title: 'Monitor & Updates',
    subtitle: 'Control real-time inotify monitoring, refresh signatures, and submit samples.',
  },
  cron: {
    title: 'Schedule & Cron',
    subtitle: 'Inspect built-in LMD cron jobs and build custom scheduled scans.',
  },
  config: {
    title: 'Config & Ignores',
    subtitle: 'Edit allowlisted conf.maldet settings and path, signature, and inotify exclusions.',
  },
  logs: {
    title: 'Event Log',
    subtitle: 'Filter and search recent Maldet event log entries.',
  },
  setup: {
    title: 'Ubuntu Setup',
    subtitle: 'Host readiness checks, installation commands, and deployment effort guide.',
  },
};

export default function App() {
  const [welcomeOpen, setWelcomeOpen] = useState(true);
  const [section, setSection] = useState<NavSection>('scan');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [environment, setEnvironment] = useState<HostEnvironment | null>(null);
  const [loadingEnv, setLoadingEnv] = useState(false);

  const [activeJob, setActiveJob] = useState<ScanJob | null>(null);
  const [jobHistory, setJobHistory] = useState<ScanJob[]>([]);
  const [externalScans, setExternalScans] = useState<ExternalScanProcess[]>([]);
  const [monitorRunning, setMonitorRunning] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const prevJobStatusRef = useRef<{ id: string; status: ScanJob['status'] } | null>(null);
  const [loadingScans, setLoadingScans] = useState(false);
  const [submittingScan, setSubmittingScan] = useState(false);
  const [stoppingScan, setStoppingScan] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const [reportsData, setReportsData] = useState<ReportsResponse | null>(null);
  const [loadingReports, setLoadingReports] = useState(false);
  const [reportsError, setReportsError] = useState<string | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<ScanReportDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [quarantineData, setQuarantineData] = useState<QuarantineResponse | null>(null);
  const [loadingQuarantine, setLoadingQuarantine] = useState(false);
  const [quarantineError, setQuarantineError] = useState<string | null>(null);

  const [monitorStatus, setMonitorStatus] = useState<MonitorStatusResponse | null>(null);
  const [loadingMonitor, setLoadingMonitor] = useState(false);
  const [monitorError, setMonitorError] = useState<string | null>(null);

  const [cronData, setCronData] = useState<CronStatusResponse | null>(null);
  const [loadingCron, setLoadingCron] = useState(false);
  const [cronError, setCronError] = useState<string | null>(null);

  const [configTab, setConfigTab] = useState<'conf' | IgnoreListKey>('conf');
  const [confData, setConfData] = useState<ConfResponse | null>(null);
  const [loadingConf, setLoadingConf] = useState(false);
  const [confError, setConfError] = useState<string | null>(null);

  const [ignoreData, setIgnoreData] = useState<IgnoreListResponse | null>(null);
  const [loadingIgnore, setLoadingIgnore] = useState(false);
  const [ignoreError, setIgnoreError] = useState<string | null>(null);

  const [logsData, setLogsData] = useState<LogsResponse | null>(null);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logTag, setLogTag] = useState('scan');
  const [logQuery, setLogQuery] = useState('');
  const [logLimit, setLogLimit] = useState(200);

  const pushToast = useCallback(
    (tone: ToastItem['tone'], title: string, detail?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, title, detail }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 5200);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const refreshEnvironment = useCallback(async () => {
    setLoadingEnv(true);
    try {
      const data = await fetchEnvironment(NO_AUTH_TOKEN);
      setEnvironment(data);
    } catch {
      // Host check failure is surfaced by missing environment status
    } finally {
      setLoadingEnv(false);
    }
  }, []);

  const refreshScans = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingScans(true);
      try {
        const data = await fetchActiveScans(NO_AUTH_TOKEN);
        const prev = prevJobStatusRef.current;
        if (
          data.active &&
          prev &&
          prev.id === data.active.id &&
          prev.status === 'running' &&
          data.active.status !== 'running'
        ) {
          if (data.active.status === 'completed') {
            pushToast(
              'ok',
              'Scan completed',
              data.active.detectedScanId
                ? `Report ${data.active.detectedScanId} is ready to inspect.`
                : data.active.targetPath,
            );
          } else if (data.active.status === 'failed') {
            pushToast('error', 'Scan failed', data.active.errorMessage ?? data.active.targetPath);
          } else if (data.active.status === 'stopped') {
            pushToast('info', 'Scan stopped', data.active.targetPath);
          }
        }
        prevJobStatusRef.current = data.active
          ? { id: data.active.id, status: data.active.status }
          : null;

        setActiveJob(data.active);
        setJobHistory(data.history);
        setExternalScans(data.externalScans);
        setMonitorRunning(data.monitorRunning);
      } catch {
        // Ignore transient polling failures
      } finally {
        if (!silent) setLoadingScans(false);
      }
    },
    [pushToast],
  );

  const refreshReports = useCallback(async () => {
    setLoadingReports(true);
    setReportsError(null);
    try {
      const data = await fetchReports(NO_AUTH_TOKEN);
      setReportsData(data);
    } catch (err) {
      setReportsError(err instanceof Error ? err.message : 'Failed to load reports.');
    } finally {
      setLoadingReports(false);
    }
  }, []);

  const refreshLogs = useCallback(async () => {
    setLoadingLogs(true);
    setLogsError(null);
    try {
      const data = await fetchLogs(NO_AUTH_TOKEN, {
        tag: logTag,
        q: logQuery,
        limit: logLimit,
      });
      setLogsData(data);
    } catch (err) {
      setLogsError(err instanceof Error ? err.message : 'Failed to load event log.');
    } finally {
      setLoadingLogs(false);
    }
  }, [logTag, logQuery, logLimit]);

  const refreshQuarantine = useCallback(async () => {
    setLoadingQuarantine(true);
    setQuarantineError(null);
    try {
      const data = await fetchQuarantine(NO_AUTH_TOKEN);
      setQuarantineData(data);
    } catch (err) {
      setQuarantineError(
        err instanceof Error ? err.message : 'Failed to load quarantine directory.',
      );
    } finally {
      setLoadingQuarantine(false);
    }
  }, []);

  const refreshMonitor = useCallback(async () => {
    setLoadingMonitor(true);
    setMonitorError(null);
    try {
      setMonitorStatus(await fetchMonitorStatus(NO_AUTH_TOKEN));
    } catch (err) {
      setMonitorError(err instanceof Error ? err.message : 'Failed to load monitor status.');
    } finally {
      setLoadingMonitor(false);
    }
  }, []);

  const refreshCron = useCallback(async () => {
    setLoadingCron(true);
    setCronError(null);
    try {
      setCronData(await fetchCronStatus(NO_AUTH_TOKEN));
    } catch (err) {
      setCronError(err instanceof Error ? err.message : 'Failed to load cron status.');
    } finally {
      setLoadingCron(false);
    }
  }, []);

  const refreshConf = useCallback(async () => {
    setLoadingConf(true);
    setConfError(null);
    try {
      setConfData(await fetchConfSettings(NO_AUTH_TOKEN));
    } catch (err) {
      setConfError(err instanceof Error ? err.message : 'Failed to load conf.maldet.');
    } finally {
      setLoadingConf(false);
    }
  }, []);

  const refreshIgnore = useCallback(async (key: IgnoreListKey) => {
    setLoadingIgnore(true);
    setIgnoreError(null);
    try {
      setIgnoreData(await fetchIgnoreList(NO_AUTH_TOKEN, key));
    } catch (err) {
      setIgnoreError(err instanceof Error ? err.message : `Failed to load ${key}.`);
    } finally {
      setLoadingIgnore(false);
    }
  }, []);

  // Initial load on app startup (behind WelcomeModal)
  useEffect(() => {
    void refreshEnvironment();
    void refreshScans();
  }, [refreshEnvironment, refreshScans]);

  // Load section-specific data on navigation
  useEffect(() => {
    if (section === 'reports') {
      void refreshReports();
    } else if (section === 'quarantine') {
      void refreshQuarantine();
    } else if (section === 'monitor') {
      void refreshMonitor();
    } else if (section === 'cron') {
      void refreshCron();
    } else if (section === 'config') {
      if (configTab === 'conf') {
        void refreshConf();
      } else {
        void refreshIgnore(configTab);
      }
    } else if (section === 'logs') {
      void refreshLogs();
    } else if (section === 'activity') {
      void refreshScans();
    }
  }, [
    section,
    configTab,
    refreshReports,
    refreshQuarantine,
    refreshMonitor,
    refreshCron,
    refreshConf,
    refreshIgnore,
    refreshLogs,
    refreshScans,
  ]);

  // Poll active/cron scans & monitor state (2s while scanning, 5s otherwise)
  useEffect(() => {
    const intervalMs = activeJob?.status === 'running' || externalScans.length > 0 ? 2000 : 5000;
    const timer = window.setInterval(() => {
      void refreshScans(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [activeJob?.status, externalScans.length, refreshScans]);

  // Refresh monitor status every 5s while viewing Monitor & Updates
  useEffect(() => {
    if (section !== 'monitor') return;
    const timer = window.setInterval(() => {
      void refreshMonitor();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [section, refreshMonitor]);

  // Drive top-bar elapsed clock only while a managed scan is running
  useEffect(() => {
    if (activeJob?.status !== 'running') return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeJob?.status]);

  const handleLaunchScan = useCallback(
    async (payload: ScanRequestPayload) => {
      setSubmittingScan(true);
      setScanError(null);
      try {
        const result = await startScan(NO_AUTH_TOKEN, payload);
        prevJobStatusRef.current = { id: result.job.id, status: result.job.status };
        setActiveJob(result.job);
        pushToast('info', 'Scan started', result.job.targetPath);
        setSection('activity');
      } catch (err) {
        setScanError(err instanceof Error ? err.message : 'Unable to start scan.');
      } finally {
        setSubmittingScan(false);
      }
    },
    [pushToast],
  );

  const handleStopJob = useCallback(
    async (jobId: string) => {
      setStoppingScan(true);
      try {
        const result = await stopScan(NO_AUTH_TOKEN, jobId);
        setActiveJob(result.job);
        void refreshScans(true);
      } catch (err) {
        pushToast('error', 'Unable to stop scan', err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setStoppingScan(false);
      }
    },
    [refreshScans, pushToast],
  );

  const handleSelectScanId = useCallback(async (scanId: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    setSelectedDetail(null);
    try {
      const detail = await fetchReportDetail(NO_AUTH_TOKEN, scanId);
      setSelectedDetail(detail);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Failed to load scan report.');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const handleOpenReportFromActivity = useCallback(
    (scanId: string) => {
      setSection('reports');
      void handleSelectScanId(scanId);
    },
    [handleSelectScanId],
  );

  const handleRunReportAction = useCallback(
    async (scanId: string, action: ReportRemediationAction) => {
      const result = await runReportAction(NO_AUTH_TOKEN, scanId, action);
      pushToast('ok', `Completed --${action}`, scanId);
      void refreshReports();
      void refreshEnvironment();
      return result;
    },
    [refreshReports, refreshEnvironment, pushToast],
  );

  const handleRestoreQuarantine = useCallback(
    async (filename: string) => {
      const result = await restoreQuarantineFile(NO_AUTH_TOKEN, filename);
      pushToast('ok', 'File restored', filename);
      void refreshQuarantine();
      void refreshEnvironment();
      return result;
    },
    [refreshQuarantine, refreshEnvironment, pushToast],
  );

  const handleDeleteQuarantine = useCallback(
    async (filename: string) => {
      await deleteQuarantineFile(NO_AUTH_TOKEN, filename);
      pushToast('ok', 'File permanently deleted', filename);
      void refreshQuarantine();
      void refreshEnvironment();
    },
    [refreshQuarantine, refreshEnvironment, pushToast],
  );

  const handlePurgeQuarantine = useCallback(async () => {
    const result = await purgeQuarantine(NO_AUTH_TOKEN);
    pushToast('ok', 'Purged quarantine & caches');
    void refreshQuarantine();
    void refreshEnvironment();
    return result;
  }, [refreshQuarantine, refreshEnvironment, pushToast]);

  const handleStartMonitor = useCallback(
    async (payload: { mode: 'users' | 'paths'; paths?: string }) => {
      const result = await startMonitor(NO_AUTH_TOKEN, payload);
      setMonitorRunning(true);
      pushToast('ok', 'Monitor started', payload.mode === 'users' ? 'Watching users' : payload.paths);
      void refreshMonitor();
      return result;
    },
    [refreshMonitor, pushToast],
  );

  const handleReloadMonitor = useCallback(async () => {
    const result = await reloadMonitor(NO_AUTH_TOKEN);
    pushToast('ok', 'Monitor config reloaded');
    void refreshMonitor();
    return result;
  }, [refreshMonitor, pushToast]);

  const handleStopMonitor = useCallback(async () => {
    const result = await stopMonitor(NO_AUTH_TOKEN);
    setMonitorRunning(false);
    pushToast('info', 'Monitor stopped');
    void refreshMonitor();
    return result;
  }, [refreshMonitor, pushToast]);

  const handleRunUpdate = useCallback(
    async (target: 'sigs' | 'ver') => {
      const result = await runMaldetUpdate(NO_AUTH_TOKEN, target);
      pushToast('ok', target === 'sigs' ? 'Signatures updated' : 'LMD version updated');
      void refreshMonitor();
      void refreshEnvironment();
      return result;
    },
    [refreshMonitor, refreshEnvironment, pushToast],
  );

  const handleSubmitSample = useCallback(
    async (filePath: string) => {
      const result = await submitCheckoutSample(NO_AUTH_TOKEN, filePath);
      pushToast('ok', 'Sample submitted to rfxn.com', filePath);
      return result;
    },
    [pushToast],
  );

  const handleSaveCustomCron = useCallback(
    async (payload: CustomCronPayload) => {
      const result = await saveCustomCron(NO_AUTH_TOKEN, payload);
      pushToast('ok', 'Custom cron saved', result.path);
      void refreshCron();
      return result;
    },
    [refreshCron, pushToast],
  );

  const handleDeleteCustomCron = useCallback(async () => {
    await deleteCustomCron(NO_AUTH_TOKEN);
    pushToast('info', 'Custom cron removed');
    void refreshCron();
  }, [refreshCron, pushToast]);

  const handleSaveConf = useCallback(
    async (values: Record<string, string>) => {
      const updated = await saveConfSettings(NO_AUTH_TOKEN, values);
      setConfData(updated);
      pushToast('ok', 'Saved conf.maldet');
      void refreshEnvironment();
    },
    [refreshEnvironment, pushToast],
  );

  const handleSaveIgnore = useCallback(
    async (key: IgnoreListKey, content: string) => {
      const updated = await saveIgnoreList(NO_AUTH_TOKEN, key, content);
      setIgnoreData(updated);
      pushToast('ok', `Saved ${key}`);
    },
    [pushToast],
  );

  const hasRunningScan = activeJob?.status === 'running';
  const currentMeta = SECTION_META[section];

  return (
    <div className="flex min-h-screen bg-[#0B0F17] text-[#E5E9F0]">
      <Sidebar
        activeSection={section}
        onSelect={setSection}
        environment={environment}
        hasRunningScan={hasRunningScan}
        externalScanCount={externalScans.length}
        monitorRunning={monitorRunning}
        onOpenWelcome={() => setWelcomeOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean single-row top bar: breadcrumb + active indicator + 1 primary action */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#1F2A3D] bg-[#0B0F17]/95 px-5 backdrop-blur-sm md:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden rounded-md p-1.5 text-[#8B98AD] hover:bg-[#172033] hover:text-[#E5E9F0]"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
              <span className="hidden sm:inline text-[#8B98AD]">Maldet-Web-GUI</span>
              <span className="hidden sm:inline text-[#324461]" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-[#E5E9F0] truncate">{currentMeta.title}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {(hasRunningScan || externalScans.length > 0) && (
              <button
                type="button"
                onClick={() => setSection('activity')}
                className="inline-flex items-center gap-2 rounded-md border border-[#38BDF8]/35 bg-[#38BDF8]/10 px-3 py-1.5 font-mono text-xs font-medium text-[#38BDF8] transition-colors hover:bg-[#38BDF8]/20 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span className="tabular-nums">
                  {hasRunningScan && activeJob
                    ? (() => {
                        const sec = Math.max(
                          0,
                          Math.floor((nowMs - new Date(activeJob.startedAt).getTime()) / 1000),
                        );
                        return `Scanning · ${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
                      })()
                    : `${externalScans.length} cron scan${externalScans.length > 1 ? 's' : ''}`}
                </span>
              </button>
            )}

            {section === 'scan' ? (
              <button
                type="button"
                onClick={() => void refreshEnvironment()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#111827] px-3.5 py-2 text-xs font-medium text-[#E5E9F0] transition-colors hover:bg-[#172033] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingEnv ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh Host</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSection('scan')}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-3.5 py-2 text-xs font-semibold text-[#0B0F17] transition-colors hover:bg-[#0EA5E9] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New Scan</span>
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-8 md:px-8">
          <div className="mb-7">
            <h1 className="text-2xl font-semibold text-[#E5E9F0]">{currentMeta.title}</h1>
            <p className="mt-1.5 text-sm text-[#8B98AD]">{currentMeta.subtitle}</p>
          </div>

          {section === 'scan' && (
            <ScanView
              environment={environment}
              loadingEnv={loadingEnv}
              onRefreshEnv={() => void refreshEnvironment()}
              hasRunningScan={hasRunningScan}
              submitting={submittingScan}
              submitError={scanError}
              onLaunchScan={handleLaunchScan}
              onNavigate={setSection}
            />
          )}

          {section === 'activity' && (
            <ActivityView
              activeJob={activeJob}
              history={jobHistory}
              externalScans={externalScans}
              loading={loadingScans}
              stopping={stoppingScan}
              onStopJob={handleStopJob}
              onOpenReport={handleOpenReportFromActivity}
              onNavigate={setSection}
            />
          )}

          {section === 'reports' && (
            <ReportsView
              maldetAvailable={Boolean(environment?.maldetAvailable)}
              data={reportsData}
              loading={loadingReports}
              error={reportsError}
              onRefresh={() => void refreshReports()}
              selectedDetail={selectedDetail}
              loadingDetail={loadingDetail}
              detailError={detailError}
              onSelectScanId={(scanId) => void handleSelectScanId(scanId)}
              onRunAction={handleRunReportAction}
              onCloseDetail={() => {
                setSelectedDetail(null);
                setDetailError(null);
              }}
              onNavigate={setSection}
            />
          )}

          {section === 'quarantine' && (
            <QuarantineView
              environment={environment}
              data={quarantineData}
              loading={loadingQuarantine}
              error={quarantineError}
              onRefresh={() => void refreshQuarantine()}
              onRestore={handleRestoreQuarantine}
              onDelete={handleDeleteQuarantine}
              onPurge={handlePurgeQuarantine}
              onNavigate={setSection}
            />
          )}

          {section === 'monitor' && (
            <MonitorUpdatesView
              environment={environment}
              status={monitorStatus}
              loading={loadingMonitor}
              error={monitorError}
              onRefresh={() => void refreshMonitor()}
              onStartMonitor={handleStartMonitor}
              onReloadMonitor={handleReloadMonitor}
              onStopMonitor={handleStopMonitor}
              onRunUpdate={handleRunUpdate}
              onSubmitSample={handleSubmitSample}
            />
          )}

          {section === 'cron' && (
            <CronView
              environment={environment}
              data={cronData}
              loading={loadingCron}
              error={cronError}
              onRefresh={() => void refreshCron()}
              onSaveCustomCron={handleSaveCustomCron}
              onDeleteCustomCron={handleDeleteCustomCron}
            />
          )}

          {section === 'config' && (
            <ConfigView
              confData={confData}
              loadingConf={loadingConf}
              confError={confError}
              onRefreshConf={() => void refreshConf()}
              onSaveConf={handleSaveConf}
              activeTab={configTab}
              onChangeTab={setConfigTab}
              ignoreData={ignoreData}
              loadingIgnore={loadingIgnore}
              ignoreError={ignoreError}
              onRefreshIgnore={(key) => void refreshIgnore(key)}
              onSaveIgnore={handleSaveIgnore}
            />
          )}

          {section === 'logs' && (
            <LogsView
              data={logsData}
              loading={loadingLogs}
              error={logsError}
              tag={logTag}
              query={logQuery}
              limit={logLimit}
              onChangeTag={setLogTag}
              onChangeQuery={setLogQuery}
              onChangeLimit={setLogLimit}
              onRefresh={() => void refreshLogs()}
              onNavigate={setSection}
            />
          )}

          {section === 'setup' && <SetupView environment={environment} />}
        </main>
      </div>

      <WelcomeModal
        open={welcomeOpen}
        environment={environment}
        loading={loadingEnv}
        onRecheck={() => void refreshEnvironment()}
        onStartApp={() => setWelcomeOpen(false)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
