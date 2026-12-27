import { FileSearch, RefreshCw, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  CommandActionResult,
  NavSection,
  ReportRemediationAction,
  ReportsResponse,
  ScanReportDetail,
} from '../shared/types.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { CopyButton } from './CopyButton.tsx';

interface ReportsViewProps {
  maldetAvailable: boolean;
  data: ReportsResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  selectedDetail: ScanReportDetail | null;
  loadingDetail: boolean;
  detailError: string | null;
  onSelectScanId: (scanId: string) => void;
  onRunAction: (scanId: string, action: ReportRemediationAction) => Promise<CommandActionResult>;
  onCloseDetail: () => void;
  onNavigate: (section: NavSection) => void;
}

type HitFilter = 'all' | 'hits' | 'clean';

export function ReportsView({
  maldetAvailable,
  data,
  loading,
  error,
  onRefresh,
  selectedDetail,
  loadingDetail,
  detailError,
  onSelectScanId,
  onRunAction,
  onCloseDetail,
  onNavigate,
}: ReportsViewProps) {
  const [search, setSearch] = useState('');
  const [hitFilter, setHitFilter] = useState<HitFilter>('all');
  const [showRaw, setShowRaw] = useState(false);
  const [pendingAction, setPendingAction] = useState<ReportRemediationAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    tone: 'ok' | 'error';
    title: string;
    detail?: string;
  } | null>(null);

  useEffect(() => {
    setShowRaw(false);
    setPendingAction(null);
    setActionFeedback(null);
  }, [selectedDetail?.scanId]);

  async function handleConfirmAction() {
    if (!selectedDetail || !pendingAction) return;
    setActionBusy(true);
    setActionFeedback(null);
    try {
      const result = await onRunAction(selectedDetail.scanId, pendingAction);
      setActionFeedback({
        tone: 'ok',
        title: `Completed maldet --${pendingAction} ${selectedDetail.scanId}`,
        detail: result.stdout || 'Action finished cleanly.',
      });
      setPendingAction(null);
    } catch (err) {
      setActionFeedback({
        tone: 'error',
        title: err instanceof Error ? err.message : 'Remediation action failed.',
      });
      setPendingAction(null);
    } finally {
      setActionBusy(false);
    }
  }

  useEffect(() => {
    if (!selectedDetail && !loadingDetail) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !pendingAction) {
        onCloseDetail();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedDetail, loadingDetail, pendingAction, onCloseDetail]);

  const filteredReports = useMemo(() => {
    const list = data?.reports ?? [];
    const q = search.trim().toLowerCase();
    return list
      .filter((report) => {
        if (hitFilter === 'hits') return report.totalHits > 0;
        if (hitFilter === 'clean') return report.totalHits === 0;
        return true;
      })
      .filter((report) => {
        if (!q) return true;
        return (
          report.scanId.toLowerCase().includes(q) ||
          report.targetPath.toLowerCase().includes(q) ||
          report.host.toLowerCase().includes(q)
        );
      });
  }, [data?.reports, search, hitFilter]);

  if (loading && !data) {
    return (
      <div className="space-y-3">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-12 animate-pulse rounded-md border border-[#1F2A3D] bg-[#111827]"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 p-6 space-y-3">
        <p className="text-sm font-semibold text-[#FCA5A5]">Unable to load scan reports</p>
        <p className="text-xs text-[#E5E9F0]">{error}</p>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#172033] px-3 py-1.5 text-xs font-medium text-[#E5E9F0] hover:bg-[#1E2A42] cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (data && !data.available) {
    return (
      <div className="rounded-lg border border-[#1F2A3D] bg-[#111827] px-6 py-14 text-center space-y-3">
        <h2 className="text-base font-semibold text-[#E5E9F0]">
          Session report directory not found on this host
        </h2>
        <p className="mx-auto max-w-lg text-sm leading-relaxed text-[#8B98AD]">
          {data.message ??
            `No readable LMD session directory was detected at ${data.sessDir}.`}
        </p>
        <div className="pt-3 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#172033] px-3.5 py-2 text-xs font-medium text-[#E5E9F0] hover:bg-[#1E2A42] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Recheck</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('setup')}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#0B0F17] hover:bg-[#0EA5E9] cursor-pointer"
          >
            <span>Ubuntu Setup</span>
          </button>
        </div>
      </div>
    );
  }

  const totalStored = data?.reports.length ?? 0;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by Scan ID or path..."
            className="w-full rounded-md border border-[#1F2A3D] bg-[#111827] py-2 pl-9 pr-3 text-sm text-[#E5E9F0] placeholder:text-[#5B687D] focus:border-[#38BDF8] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-3">
          <div
            role="tablist"
            aria-label="Filter reports by hits"
            className="inline-flex rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-1"
          >
            {(
              [
                ['all', 'All'],
                ['hits', 'With Hits'],
                ['clean', 'Clean'],
              ] as Array<[HitFilter, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={hitFilter === value}
                onClick={() => setHitFilter(value)}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  hitFilter === value
                    ? 'bg-[#172033] text-[#E5E9F0]'
                    : 'text-[#8B98AD] hover:text-[#E5E9F0]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#111827] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#172033] whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Reports table or empty state */}
      {totalStored === 0 ? (
        <div className="rounded-lg border border-[#1F2A3D] bg-[#111827] px-6 py-14 text-center">
          <h2 className="text-base font-semibold text-[#E5E9F0]">No scan reports stored yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#8B98AD]">
            Completed scans written to <code className="font-mono text-[#CBD5E1]">{data?.sessDir}</code>{' '}
            will appear here automatically.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('scan')}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#0B0F17] hover:bg-[#0EA5E9] cursor-pointer"
          >
            <FileSearch className="h-4 w-4" aria-hidden="true" />
            <span>Run First Scan</span>
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#1F2A3D] bg-[#111827]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1F2A3D] text-xs font-medium text-[#8B98AD]">
                <th className="px-4 py-3">Scan ID</th>
                <th className="px-4 py-3">Target Path</th>
                <th className="px-4 py-3">Started</th>
                <th className="px-4 py-3 text-right">Files</th>
                <th className="px-4 py-3 text-right">Hits</th>
                <th className="px-4 py-3 text-right">Cleaned</th>
                <th className="px-4 py-3 text-right">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2A3D] text-sm">
              {filteredReports.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-[#8B98AD]">
                    No reports match the current filter.
                  </td>
                </tr>
              ) : (
                filteredReports.map((report) => (
                  <tr
                    key={report.scanId}
                    onClick={() => onSelectScanId(report.scanId)}
                    className="h-[42px] cursor-pointer hover:bg-[#172033]/70 transition-colors"
                  >
                    <td className="px-4 py-2 font-mono text-xs tabular-nums text-[#E5E9F0] whitespace-nowrap">
                      {report.scanId}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-[#CBD5E1] max-w-[280px] truncate">
                      {report.targetPath}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs tabular-nums text-[#8B98AD] whitespace-nowrap">
                      {report.startedAt}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs tabular-nums text-right text-[#CBD5E1]">
                      {report.totalFiles.toLocaleString()}
                    </td>
                    <td
                      className={`px-4 py-2 font-mono text-xs font-semibold tabular-nums text-right ${
                        report.totalHits > 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'
                      }`}
                    >
                      {report.totalHits.toLocaleString()}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs tabular-nums text-right text-[#CBD5E1]">
                      {report.totalCleaned.toLocaleString()}
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectScanId(report.scanId);
                        }}
                        className="text-xs font-medium text-[#38BDF8] hover:underline cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Report Detail Drawer */}
      {(selectedDetail || loadingDetail || detailError) && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={onCloseDetail}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Scan report detail"
            className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-[#1F2A3D] bg-[#0D131F]"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#1F2A3D] px-6 py-4">
              <div className="min-w-0">
                <div className="text-xs text-[#8B98AD]">Scan Report</div>
                <h3 className="truncate font-mono text-sm font-semibold tabular-nums text-[#E5E9F0]">
                  {selectedDetail?.scanId ?? 'Loading...'}
                </h3>
              </div>
              <button
                type="button"
                onClick={onCloseDetail}
                className="rounded-md p-1.5 text-[#8B98AD] hover:bg-[#172033] hover:text-[#E5E9F0] cursor-pointer"
                aria-label="Close report drawer"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {loadingDetail && (
                <div className="space-y-3">
                  <div className="h-24 animate-pulse rounded-md bg-[#111827]" />
                  <div className="h-48 animate-pulse rounded-md bg-[#111827]" />
                </div>
              )}

              {detailError && (
                <div className="rounded-md border border-[#EF4444]/30 bg-[#EF4444]/10 p-4 text-xs text-[#FCA5A5]">
                  {detailError}
                </div>
              )}

              {selectedDetail && !loadingDetail && (
                <>
                  <div className="grid grid-cols-3 gap-4 border-b border-[#1F2A3D] pb-5">
                    <div>
                      <div className="text-xs text-[#8B98AD]">Total Files</div>
                      <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#E5E9F0]">
                        {selectedDetail.totalFiles.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#8B98AD]">Total Hits</div>
                      <div
                        className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                          selectedDetail.totalHits > 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'
                        }`}
                      >
                        {selectedDetail.totalHits.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#8B98AD]">Cleaned</div>
                      <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#E5E9F0]">
                        {selectedDetail.totalCleaned.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-[#8B98AD]">Host</dt>
                      <dd className="mt-0.5 font-mono text-[#CBD5E1]">{selectedDetail.host}</dd>
                    </div>
                    <div>
                      <dt className="text-[#8B98AD]">Target Path</dt>
                      <dd className="mt-0.5 break-all font-mono text-[#CBD5E1]">
                        {selectedDetail.targetPath}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8B98AD]">Started</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-[#CBD5E1]">
                        {selectedDetail.startedAt}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8B98AD]">Completed</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-[#CBD5E1]">
                        {selectedDetail.completedAt}
                      </dd>
                    </div>
                  </dl>

                  {/* Batch remediation actions */}
                  <div className="space-y-3 border-y border-[#1F2A3D] py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#CBD5E1]">
                        Remediation Actions
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!maldetAvailable || selectedDetail.totalHits === 0}
                          onClick={() => setPendingAction('quarantine')}
                          className="rounded-md border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-1.5 text-xs font-medium text-[#FCD34D] transition-colors hover:bg-[#F59E0B]/20 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                        >
                          Quarantine All
                        </button>
                        <button
                          type="button"
                          disabled={!maldetAvailable || selectedDetail.totalHits === 0}
                          onClick={() => setPendingAction('clean')}
                          className="rounded-md border border-[#1F2A3D] bg-[#172033] px-3 py-1.5 text-xs font-medium text-[#E5E9F0] transition-colors hover:bg-[#1E2A42] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                        >
                          Clean Injections
                        </button>
                        <button
                          type="button"
                          disabled={!maldetAvailable}
                          onClick={() => setPendingAction('restore')}
                          className="rounded-md border border-[#1F2A3D] bg-[#172033] px-3 py-1.5 text-xs font-medium text-[#38BDF8] transition-colors hover:bg-[#1E2A42] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                        >
                          Restore Batch
                        </button>
                      </div>
                    </div>

                    {actionFeedback && (
                      <div
                        role={actionFeedback.tone === 'error' ? 'alert' : 'status'}
                        className={`rounded-md border px-3 py-2 text-xs space-y-1 ${
                          actionFeedback.tone === 'error'
                            ? 'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#FCA5A5]'
                            : 'border-[#22C55E]/30 bg-[#22C55E]/10 text-[#BBF7D0]'
                        }`}
                      >
                        <div className="font-semibold">{actionFeedback.title}</div>
                        {actionFeedback.detail && (
                          <pre className="whitespace-pre-wrap break-words font-mono text-[11px] opacity-90">
                            {actionFeedback.detail}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[#E5E9F0]">File Hit List</h4>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowRaw((prev) => !prev)}
                          className="text-xs font-medium text-[#38BDF8] hover:underline cursor-pointer"
                        >
                          {showRaw ? 'Show Parsed Table' : 'Show Raw Report'}
                        </button>
                        <CopyButton text={selectedDetail.rawReport} label="Copy Raw" />
                      </div>
                    </div>

                    {showRaw ? (
                      <pre className="max-h-[420px] overflow-auto rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-4 font-mono text-xs leading-relaxed text-[#CBD5E1] whitespace-pre-wrap break-all">
                        {selectedDetail.rawReport}
                      </pre>
                    ) : selectedDetail.hits.length === 0 ? (
                      <div className="rounded-md border border-[#1F2A3D] bg-[#111827] px-4 py-8 text-center text-sm text-[#8B98AD]">
                        No malware hits recorded in this scan report.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-md border border-[#1F2A3D] bg-[#111827]">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[#1F2A3D] text-[#8B98AD]">
                              <th className="px-3 py-2.5">Engine</th>
                              <th className="px-3 py-2.5">Signature</th>
                              <th className="px-3 py-2.5">Path</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#1F2A3D]">
                            {selectedDetail.hits.map((hit, idx) => (
                              <tr key={`${hit.filePath}-${idx}`} className="align-top">
                                <td className="px-3 py-2.5 font-mono text-[#CBD5E1] whitespace-nowrap">
                                  {hit.engine}
                                </td>
                                <td className="px-3 py-2.5 font-mono text-[#FCA5A5] break-all">
                                  {hit.signature}
                                </td>
                                <td className="px-3 py-2.5 font-mono text-[#E5E9F0] break-all">
                                  <div>{hit.filePath}</div>
                                  {hit.quarantinePath && (
                                    <div className="mt-1 text-[#8B98AD]">
                                      Quarantined: {hit.quarantinePath}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      <ConfirmDialog
        open={pendingAction !== null && selectedDetail !== null}
        title={
          pendingAction === 'quarantine'
            ? 'Quarantine all hits in this scan?'
            : pendingAction === 'clean'
              ? 'Clean malware injections from this scan?'
              : 'Restore all quarantined files from this scan?'
        }
        description={
          pendingAction === 'quarantine'
            ? `Moves all flagged files from scan ${selectedDetail?.scanId ?? ''} into the maldet quarantine directory.`
            : pendingAction === 'clean'
              ? `Attempts to strip string-based malware injections from flagged files in scan ${selectedDetail?.scanId ?? ''}.`
              : `Restores quarantined files from scan ${selectedDetail?.scanId ?? ''} back to their original paths and permissions.`
        }
        commandPreview={
          selectedDetail && pendingAction
            ? `sudo maldet --${pendingAction} ${selectedDetail.scanId}`
            : undefined
        }
        confirmLabel={
          pendingAction === 'quarantine'
            ? 'Quarantine Hits'
            : pendingAction === 'clean'
              ? 'Clean Files'
              : 'Restore Batch'
        }
        tone={pendingAction === 'quarantine' ? 'danger' : 'primary'}
        submitting={actionBusy}
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
