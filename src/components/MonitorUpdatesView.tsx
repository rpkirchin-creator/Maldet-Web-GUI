import { Download, Loader2, Play, RefreshCw, Send, Square } from 'lucide-react';
import { useState } from 'react';
import type {
  CommandActionResult,
  HostEnvironment,
  MonitorStatusResponse,
} from '../shared/types.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { CopyButton } from './CopyButton.tsx';

interface MonitorUpdatesViewProps {
  environment: HostEnvironment | null;
  status: MonitorStatusResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onStartMonitor: (payload: { mode: 'users' | 'paths'; paths?: string }) => Promise<CommandActionResult>;
  onReloadMonitor: () => Promise<CommandActionResult>;
  onStopMonitor: () => Promise<CommandActionResult>;
  onRunUpdate: (target: 'sigs' | 'ver') => Promise<CommandActionResult>;
  onSubmitSample: (filePath: string) => Promise<CommandActionResult>;
}

export function MonitorUpdatesView({
  environment,
  status,
  loading,
  error,
  onRefresh,
  onStartMonitor,
  onReloadMonitor,
  onStopMonitor,
  onRunUpdate,
  onSubmitSample,
}: MonitorUpdatesViewProps) {
  const [monitorMode, setMonitorMode] = useState<'users' | 'paths'>('users');
  const [customPaths, setCustomPaths] = useState(
    environment?.existingRoots[0] ?? environment?.allowedRoots[0] ?? '/var/www',
  );
  const [samplePath, setSamplePath] = useState('');
  const [confirmCheckoutOpen, setConfirmCheckoutOpen] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'error';
    title: string;
    detail?: string;
    command?: string;
  } | null>(null);

  const maldetReady = Boolean(status?.maldetAvailable ?? environment?.maldetAvailable);
  const monitorPreview =
    monitorMode === 'users'
      ? 'sudo maldet --monitor users'
      : `sudo maldet --monitor ${customPaths.trim() || '/var/www'}`;

  async function runAction(label: string, fn: () => Promise<CommandActionResult>, okTitle: string) {
    setBusyAction(label);
    setFeedback(null);
    try {
      const result = await fn();
      setFeedback({
        tone: 'ok',
        title: okTitle,
        detail: result.stdout || result.stderr || 'Completed without output.',
        command: result.commandPreview,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: err instanceof Error ? err.message : 'Action failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Summary strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#1F2A3D] rounded-lg border border-[#1F2A3D] bg-[#111827]">
        <div className="p-5">
          <div className="text-xs font-medium text-[#8B98AD]">Monitor Daemon</div>
          <div
            className={`mt-2 inline-flex items-center gap-1.5 text-sm font-semibold ${
              loading && !status
                ? 'text-[#8B98AD]'
                : status?.running
                  ? 'text-[#22C55E]'
                  : 'text-[#CBD5E1]'
            }`}
          >
            {status?.running && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            <span>
              {loading && !status ? 'Checking...' : status?.running ? 'Running' : 'Stopped'}
            </span>
          </div>
          <div className="mt-1 font-mono text-xs tabular-nums text-[#8B98AD]">
            {status?.running ? `PID ${status.pids.join(', ')}` : `Default: ${status?.defaultMonitorMode ?? 'users'}`}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-[#8B98AD]">inotify-tools</div>
          <div
            className={`mt-2 text-sm font-semibold ${
              status?.inotifyAvailable ? 'text-[#22C55E]' : 'text-[#F59E0B]'
            }`}
          >
            {status?.inotifyAvailable ? 'Installed' : 'Not found'}
          </div>
          <div className="mt-1 text-xs text-[#8B98AD]">Required for real-time watches</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-[#8B98AD]">Signature Version</div>
          <div className="mt-2 font-mono text-sm font-semibold tabular-nums text-[#E5E9F0]">
            {status?.sigVersion ?? 'Unavailable'}
          </div>
          <div className="mt-1 truncate font-mono text-xs text-[#8B98AD]">
            {status?.sigUpdatedAt ? new Date(status.sigUpdatedAt).toLocaleDateString() : 'sigs/ unreadable'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-[#8B98AD]">Signature Files</div>
          <div className="mt-2 font-mono text-sm font-semibold tabular-nums text-[#E5E9F0]">
            {status?.sigFileCount ? status.sigFileCount.toLocaleString() : '—'}
          </div>
          <div className="mt-1 truncate font-mono text-xs text-[#8B98AD]">
            {status?.sigsDir ?? '/usr/local/maldetect/sigs'}
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FCA5A5]"
        >
          {error}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-xs space-y-1.5 ${
            feedback.tone === 'error'
              ? 'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#FCA5A5]'
              : 'border-[#22C55E]/30 bg-[#22C55E]/10 text-[#BBF7D0]'
          }`}
        >
          <div className="font-semibold">{feedback.title}</div>
          {feedback.detail && (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] opacity-90">
              {feedback.detail}
            </pre>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Real-Time Monitor */}
        <section className="lg:col-span-7 flex flex-col justify-between rounded-lg border border-[#1F2A3D] bg-[#111827] p-6 space-y-5">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#E5E9F0]">
                  Real-Time Monitor (<code className="font-mono text-sm">inotify</code>)
                </h2>
                <p className="mt-1 text-xs text-[#8B98AD]">
                  Watch user home directories or specific paths continuously for newly uploaded or
                  modified malware.
                </p>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#172033] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:bg-[#1E2A42] whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>

            <div>
              <div
                role="tablist"
                aria-label="Monitor mode"
                className="inline-flex rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={monitorMode === 'users'}
                  onClick={() => setMonitorMode('users')}
                  className={`rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    monitorMode === 'users'
                      ? 'bg-[#172033] text-[#E5E9F0]'
                      : 'text-[#8B98AD] hover:text-[#E5E9F0]'
                  }`}
                >
                  Users Mode
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={monitorMode === 'paths'}
                  onClick={() => setMonitorMode('paths')}
                  className={`rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    monitorMode === 'paths'
                      ? 'bg-[#172033] text-[#E5E9F0]'
                      : 'text-[#8B98AD] hover:text-[#E5E9F0]'
                  }`}
                >
                  Custom Paths
                </button>
              </div>
            </div>

            {monitorMode === 'paths' && (
              <div className="space-y-2">
                <label htmlFor="monitor-paths" className="block text-xs font-medium text-[#CBD5E1]">
                  Comma-separated directories (no wildcards)
                </label>
                <input
                  id="monitor-paths"
                  type="text"
                  value={customPaths}
                  onChange={(e) => setCustomPaths(e.target.value)}
                  placeholder="/var/www,/home"
                  className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3.5 py-2 font-mono text-sm text-[#E5E9F0] placeholder:text-[#5B687D] focus:border-[#38BDF8] focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8B98AD]">
                  <span>Allowed roots:</span>
                  {(environment?.allowedRoots ?? ['/var/www', '/home', '/tmp']).map((root) => (
                    <button
                      key={root}
                      type="button"
                      onClick={() => setCustomPaths(root)}
                      className="font-mono text-[#CBD5E1] underline decoration-[#1F2A3D] underline-offset-4 hover:text-[#38BDF8] cursor-pointer"
                    >
                      {root}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#8B98AD]">
                <span>Command Preview</span>
                <CopyButton text={monitorPreview} label="Copy" />
              </div>
              <pre className="overflow-x-auto rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-3 font-mono text-xs text-[#CBD5E1] whitespace-pre-wrap break-all">
                {monitorPreview}
              </pre>
            </div>

            {status?.running && status.commandLines.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs text-[#8B98AD]">Active Process</div>
                <pre className="max-h-24 overflow-auto rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-3 font-mono text-[11px] text-[#86EFAC]">
                  {status.commandLines.join('\n')}
                </pre>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#1F2A3D]">
            <button
              type="button"
              disabled={!maldetReady || busyAction !== null}
              onClick={() =>
                void runAction(
                  'monitor_start',
                  () =>
                    onStartMonitor({
                      mode: monitorMode,
                      paths: monitorMode === 'paths' ? customPaths : undefined,
                    }),
                  `Started monitor mode (${monitorMode})`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-3.5 py-2 text-xs font-semibold text-[#0B0F17] hover:bg-[#0EA5E9] disabled:bg-[#172033] disabled:text-[#64748B] disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
            >
              {busyAction === 'monitor_start' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{busyAction === 'monitor_start' ? 'Starting...' : 'Start Monitor'}</span>
            </button>

            <button
              type="button"
              disabled={!maldetReady || busyAction !== null}
              onClick={() =>
                void runAction('monitor_reload', onReloadMonitor, 'Reloaded monitor configuration')
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#172033] px-3.5 py-2 text-xs font-medium text-[#E5E9F0] hover:bg-[#1E2A42] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${busyAction === 'monitor_reload' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{busyAction === 'monitor_reload' ? 'Reloading...' : 'Reload Config'}</span>
            </button>

            <button
              type="button"
              disabled={!maldetReady || busyAction !== null}
              onClick={() =>
                void runAction('monitor_stop', onStopMonitor, 'Stopped monitor daemon')
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2 text-xs font-semibold text-[#FCA5A5] hover:bg-[#EF4444]/20 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
            >
              {busyAction === 'monitor_stop' ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              ) : (
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              )}
              <span>{busyAction === 'monitor_stop' ? 'Stopping...' : 'Stop (-k)'}</span>
            </button>
          </div>
        </section>

        {/* Updates & Sample Submission */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <section className="rounded-lg border border-[#1F2A3D] bg-[#111827] p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#E5E9F0]">Updates</h2>
              <p className="mt-1 text-xs text-[#8B98AD]">
                Refresh malware signatures and cleaner rules, or upgrade the core LMD release from{' '}
                <code className="font-mono text-[#CBD5E1]">rfxn.com</code>.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-3.5">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#E5E9F0]">Signature Database</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#8B98AD]">
                    maldet --update-sigs
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <CopyButton text="sudo maldet --update-sigs" label="Copy" />
                  <button
                    type="button"
                    disabled={!maldetReady || busyAction !== null}
                    onClick={() =>
                      void runAction(
                        'update_sigs',
                        () => onRunUpdate('sigs'),
                        'Updated LMD malware signatures',
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-[#0B0F17] hover:bg-[#0EA5E9] disabled:bg-[#172033] disabled:text-[#64748B] disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                  >
                    {busyAction === 'update_sigs' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{busyAction === 'update_sigs' ? 'Updating...' : 'Update Sigs'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-3.5">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#E5E9F0]">Application Version</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#8B98AD]">
                    maldet --update-ver
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <CopyButton text="sudo maldet --update-ver" label="Copy" />
                  <button
                    type="button"
                    disabled={!maldetReady || busyAction !== null}
                    onClick={() =>
                      void runAction(
                        'update_ver',
                        () => onRunUpdate('ver'),
                        'Checked and updated LMD version',
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#172033] px-3 py-1.5 text-xs font-medium text-[#E5E9F0] hover:bg-[#1E2A42] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                  >
                    {busyAction === 'update_ver' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>{busyAction === 'update_ver' ? 'Checking...' : 'Update App'}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section className="flex-1 rounded-lg border border-[#1F2A3D] bg-[#111827] p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#E5E9F0]">
                Sample Submission (<code className="font-mono text-sm">--checkout</code>)
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#8B98AD]">
                Submit a suspected malware file inside allowed scan roots or quarantine to{' '}
                <code className="font-mono text-[#CBD5E1]">rfxn.com</code> for signature review.
              </p>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                value={samplePath}
                onChange={(e) => setSamplePath(e.target.value)}
                placeholder="/usr/local/maldetect/quarantine/sample.php.1234"
                className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3.5 py-2 font-mono text-xs text-[#E5E9F0] placeholder:text-[#5B687D] focus:border-[#38BDF8] focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <CopyButton
                  text={`sudo maldet --checkout ${samplePath.trim() || '/path/to/file'}`}
                  label="Copy Command"
                />
                <button
                  type="button"
                  disabled={!maldetReady || !samplePath.trim() || busyAction !== null}
                  onClick={() => setConfirmCheckoutOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#172033] px-3.5 py-2 text-xs font-medium text-[#E5E9F0] hover:bg-[#1E2A42] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Submit Sample</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmCheckoutOpen}
        title="Submit suspected malware sample?"
        description="This uploads the selected file externally to rfxn.com via maldet --checkout for threat-intelligence analysis. Verify the file does not contain passwords, keys, or private user data."
        commandPreview={`sudo maldet --checkout ${samplePath.trim()}`}
        confirmLabel="Submit to rfxn.com"
        tone="danger"
        requireText="SUBMIT"
        submitting={busyAction === 'checkout'}
        onConfirm={async () => {
          setConfirmCheckoutOpen(false);
          await runAction(
            'checkout',
            () => onSubmitSample(samplePath.trim()),
            `Submitted sample ${samplePath.trim()}`,
          );
        }}
        onCancel={() => setConfirmCheckoutOpen(false)}
      />
    </div>
  );
}
