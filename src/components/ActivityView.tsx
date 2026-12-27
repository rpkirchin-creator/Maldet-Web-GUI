import { FileSearch, Loader2, ScrollText, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ExternalScanProcess, NavSection, ScanJob } from '../shared/types.ts';
import { CopyButton } from './CopyButton.tsx';

interface ActivityViewProps {
  activeJob: ScanJob | null;
  history: ScanJob[];
  externalScans: ExternalScanProcess[];
  loading: boolean;
  stopping: boolean;
  onStopJob: (jobId: string) => Promise<void>;
  onOpenReport: (scanId: string) => void;
  onNavigate: (section: NavSection) => void;
}

function getStatusTextClass(status: ScanJob['status']): string {
  switch (status) {
    case 'running':
      return 'text-[#38BDF8]';
    case 'completed':
      return 'text-[#22C55E]';
    case 'stopped':
      return 'text-[#F59E0B]';
    case 'failed':
      return 'text-[#EF4444]';
  }
}

function formatTime(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatElapsed(startedAt: string, nowMs: number): string {
  const start = new Date(startedAt).getTime();
  if (Number.isNaN(start)) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - start) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function ActivityView({
  activeJob,
  history,
  externalScans,
  loading,
  stopping,
  onStopJob,
  onOpenReport,
  onNavigate,
}: ActivityViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (activeJob?.status !== 'running') return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeJob?.status]);

  if (loading && !activeJob && history.length === 0 && externalScans.length === 0) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-lg border border-[#1F2A3D] bg-[#111827]" />
        <div className="h-64 animate-pulse rounded-lg border border-[#1F2A3D] bg-[#111827]" />
      </div>
    );
  }

  const displayJob = activeJob ?? history[0] ?? null;

  return (
    <div className="space-y-8">
      {/* External / cron-triggered background scans detected on host */}
      {externalScans.length > 0 && (
        <section className="rounded-lg border border-[#38BDF8]/30 bg-[#111827] overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-[#1F2A3D] px-5 py-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#E5E9F0]">
              <Loader2 className="h-4 w-4 animate-spin text-[#38BDF8]" aria-hidden="true" />
              <span>Background / Cron Scans Active</span>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#38BDF8]">
              {externalScans.length} running
            </span>
          </div>
          <div className="h-0.5 w-full overflow-hidden bg-[#1F2A3D]">
            <div className="scan-bar-indicator h-full w-1/3 bg-[#38BDF8]" />
          </div>
          <div className="divide-y divide-[#1F2A3D]">
            {externalScans.map((proc) => (
              <div
                key={proc.pid}
                className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between text-xs"
              >
                <code className="break-all font-mono text-[#E5E9F0]">{proc.command}</code>
                <span className="font-mono tabular-nums text-[#8B98AD] shrink-0">
                  PID {proc.pid}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Managed scan job card or empty state */}
      {!displayJob ? (
        externalScans.length === 0 && (
          <div className="rounded-lg border border-[#1F2A3D] bg-[#111827] px-6 py-16 text-center">
            <h2 className="text-base font-semibold text-[#E5E9F0]">No scan jobs in this session</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#8B98AD]">
              Launch an on-demand or recent file scan to track live progress, elapsed time,
              stdout/stderr output, and detected report IDs. Cron-triggered scans running on the
              host will also appear here automatically.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('scan')}
              className="mt-6 inline-flex items-center gap-2 rounded-md bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#0B0F17] transition-colors hover:bg-[#0EA5E9] cursor-pointer"
            >
              <FileSearch className="h-4 w-4" aria-hidden="true" />
              <span>Configure First Scan</span>
            </button>
          </div>
        )
      ) : (
        <section className="rounded-lg border border-[#1F2A3D] bg-[#111827] overflow-hidden">
          {displayJob.status === 'running' && (
            <div className="h-0.5 w-full overflow-hidden bg-[#1F2A3D]">
              <div className="scan-bar-indicator h-full w-1/3 bg-[#38BDF8]" />
            </div>
          )}

          <div className="p-6 space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#8B98AD]">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold capitalize ${getStatusTextClass(displayJob.status)}`}
                  >
                    {displayJob.status === 'running' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>{displayJob.stopRequested && displayJob.status === 'running' ? 'stopping' : displayJob.status}</span>
                  </span>
                  {displayJob.status === 'running' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-[#E5E9F0]">
                        {formatElapsed(displayJob.startedAt, nowMs)} elapsed
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">
                    {displayJob.mode === 'all'
                      ? 'Full scan (-a)'
                      : `Recent scan (-r, ${displayJob.recentDays}d)`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Started {formatTime(displayJob.startedAt)}
                  </span>
                </div>
                <h2 className="truncate font-mono text-base font-medium text-[#E5E9F0]">
                  {displayJob.targetPath}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <CopyButton text={displayJob.commandPreview} label="Copy Command" />
                {displayJob.detectedScanId && displayJob.status !== 'running' && (
                  <button
                    type="button"
                    onClick={() => onOpenReport(displayJob.detectedScanId!)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-3.5 py-1.5 text-xs font-semibold text-[#0B0F17] transition-colors hover:bg-[#0EA5E9] whitespace-nowrap cursor-pointer"
                  >
                    <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open Report</span>
                  </button>
                )}
                {displayJob.status === 'running' && (
                  <button
                    type="button"
                    disabled={stopping || displayJob.stopRequested}
                    onClick={() => onStopJob(displayJob.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-1.5 text-xs font-semibold text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/20 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    {stopping || displayJob.stopRequested ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    )}
                    <span>{stopping || displayJob.stopRequested ? 'Stopping...' : 'Stop Scan'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-[#1F2A3D] pt-4 text-xs">
              <div>
                <div className="text-[#8B98AD]">Completed</div>
                <div className="mt-1 font-mono tabular-nums text-[#E5E9F0]">
                  {formatTime(displayJob.completedAt)}
                </div>
              </div>
              <div>
                <div className="text-[#8B98AD]">Exit Code</div>
                <div className="mt-1 font-mono tabular-nums text-[#E5E9F0]">
                  {displayJob.exitCode !== null ? displayJob.exitCode : '—'}
                </div>
              </div>
              <div>
                <div className="text-[#8B98AD]">Detected Scan ID</div>
                <div className="mt-1 font-mono tabular-nums text-[#E5E9F0]">
                  {displayJob.detectedScanId ?? 'Pending'}
                </div>
              </div>
              <div>
                <div className="text-[#8B98AD]">Process PID</div>
                <div className="mt-1 font-mono text-[#E5E9F0]">
                  {displayJob.pid ?? 'Unavailable'}
                </div>
              </div>
            </div>

            {displayJob.errorMessage && (
              <div className="rounded-md border border-[#EF4444]/30 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs text-[#FCA5A5]">
                {displayJob.errorMessage}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#8B98AD]">
                <span>Process Output</span>
                <span className="font-mono tabular-nums">
                  {[
                    ...displayJob.stdoutTail,
                    ...(displayJob.stderrTail.length > 0
                      ? ['--- stderr ---', ...displayJob.stderrTail]
                      : []),
                  ].length}{' '}
                  lines
                </span>
              </div>
              <pre className="max-h-[360px] overflow-auto rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-4 font-mono text-xs leading-relaxed text-[#CBD5E1] whitespace-pre-wrap break-words">
                {displayJob.stdoutTail.length > 0 || displayJob.stderrTail.length > 0
                  ? [
                      ...displayJob.stdoutTail,
                      ...(displayJob.stderrTail.length > 0
                        ? ['--- stderr ---', ...displayJob.stderrTail]
                        : []),
                    ].join('\n')
                  : displayJob.status === 'running'
                    ? 'Waiting for maldet output...'
                    : 'No stdout/stderr output captured.'}
              </pre>
            </div>
          </div>
        </section>
      )}

      {/* Session job history table */}
      {history.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-[#E5E9F0]">Recent Session Jobs</h3>
          <div className="overflow-x-auto rounded-lg border border-[#1F2A3D] bg-[#111827]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1F2A3D] text-xs font-medium text-[#8B98AD]">
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Target Path</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Started</th>
                  <th className="px-4 py-3 text-right">Exit</th>
                  <th className="px-4 py-3 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2A3D] text-sm">
                {history.map((job) => (
                  <tr key={job.id} className="h-[42px] hover:bg-[#172033]/60 transition-colors">
                    <td className={`px-4 py-2 text-xs font-medium capitalize ${getStatusTextClass(job.status)}`}>
                      {job.status}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-[#E5E9F0] max-w-[280px] truncate">
                      {job.targetPath}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-[#8B98AD] whitespace-nowrap">
                      {job.mode === 'all' ? '-a' : `-r ${job.recentDays}d`}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs tabular-nums text-[#8B98AD] whitespace-nowrap">
                      {formatTime(job.startedAt)}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs tabular-nums text-right text-[#CBD5E1]">
                      {job.exitCode !== null ? job.exitCode : '—'}
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      {job.detectedScanId ? (
                        <button
                          type="button"
                          onClick={() => onOpenReport(job.detectedScanId!)}
                          className="text-xs font-medium text-[#38BDF8] hover:underline cursor-pointer"
                        >
                          View
                        </button>
                      ) : (
                        <span className="text-xs text-[#64748B]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
