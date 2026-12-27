import { RefreshCw, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  CommandActionResult,
  HostEnvironment,
  NavSection,
  QuarantineItem,
  QuarantineResponse,
} from '../shared/types.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { CopyButton } from './CopyButton.tsx';

interface QuarantineViewProps {
  environment: HostEnvironment | null;
  data: QuarantineResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onRestore: (filename: string) => Promise<CommandActionResult>;
  onDelete: (filename: string) => Promise<void>;
  onPurge: () => Promise<CommandActionResult>;
  onNavigate: (section: NavSection) => void;
}

type PendingAction =
  | { kind: 'restore'; item: QuarantineItem }
  | { kind: 'delete'; item: QuarantineItem }
  | { kind: 'purge' }
  | null;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const REFERENCE_COMMANDS = [
  {
    label: 'Quarantine all hits from a scan',
    cmd: 'sudo maldet --quarantine <SCANID>',
  },
  {
    label: 'Clean injected strings from a scan',
    cmd: 'sudo maldet --clean <SCANID>',
  },
  {
    label: 'Restore a single quarantined file',
    cmd: 'sudo maldet --restore /usr/local/maldetect/quarantine/<FILE>',
  },
  {
    label: 'Delete a single quarantined file permanently',
    cmd: 'sudo rm -f /usr/local/maldetect/quarantine/<FILE>',
  },
  {
    label: 'Purge quarantine queue, logs, and cache',
    cmd: 'sudo maldet --purge',
  },
];

export function QuarantineView({
  environment,
  data,
  loading,
  error,
  onRefresh,
  onRestore,
  onDelete,
  onPurge,
  onNavigate,
}: QuarantineViewProps) {
  const [search, setSearch] = useState('');
  const [pending, setPending] = useState<PendingAction>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'error';
    title: string;
    detail?: string;
    command?: string;
  } | null>(null);

  const items = data?.items ?? [];
  const totalBytes = useMemo(
    () => items.reduce((sum, item) => sum + item.sizeBytes, 0),
    [items],
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.filename.toLowerCase().includes(q) ||
        (item.originalPath ?? '').toLowerCase().includes(q) ||
        (item.md5 ?? '').toLowerCase().includes(q),
    );
  }, [items, search]);

  async function handleConfirm() {
    if (!pending) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (pending.kind === 'restore') {
        const result = await onRestore(pending.item.filename);
        setFeedback({
          tone: 'ok',
          title: `Restored ${pending.item.filename}`,
          detail: result.stdout || 'File restored to its original path and permissions.',
          command: result.commandPreview,
        });
      } else if (pending.kind === 'delete') {
        await onDelete(pending.item.filename);
        setFeedback({
          tone: 'ok',
          title: `Permanently deleted ${pending.item.filename}`,
          detail: 'Removed the quarantined file and its companion metadata file.',
        });
      } else if (pending.kind === 'purge') {
        const result = await onPurge();
        setFeedback({
          tone: 'ok',
          title: 'Purged maldet quarantine, logs, and temp cache',
          detail: result.stdout || 'maldet --purge completed.',
          command: result.commandPreview,
        });
      }
      setPending(null);
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: err instanceof Error ? err.message : 'Operation failed.',
      });
      setPending(null);
    } finally {
      setBusy(false);
    }
  }

  const maldetReady = Boolean(environment?.maldetAvailable);

  return (
    <div className="space-y-6">
      {/* Flat summary strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#1F2A3D] rounded-lg border border-[#1F2A3D] bg-[#111827]">
        <div className="p-5">
          <div className="text-xs font-medium text-[#8B98AD]">Quarantined Files</div>
          <div className="mt-2 font-mono text-sm font-semibold tabular-nums text-[#E5E9F0]">
            {data?.available ? items.length.toLocaleString() : '—'}
          </div>
          <div className="mt-1 text-xs text-[#8B98AD]">Excluding .info metadata</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#8B98AD]">Total Size</div>
          <div className="mt-2 font-mono text-sm font-semibold tabular-nums text-[#E5E9F0]">
            {data?.available ? formatBytes(totalBytes) : '—'}
          </div>
          <div className="mt-1 text-xs text-[#8B98AD]">Isolated disk usage</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#8B98AD]">Directory Access</div>
          <div
            className={`mt-2 text-sm font-semibold ${
              data?.available ? 'text-[#22C55E]' : 'text-[#F59E0B]'
            }`}
          >
            {loading && !data
              ? 'Checking...'
              : data?.available
                ? 'Readable'
                : 'Unavailable'}
          </div>
          <div className="mt-1 truncate font-mono text-xs text-[#8B98AD]">
            {data?.quarantineDir ?? `${environment?.baseDir ?? '/usr/local/maldetect'}/quarantine`}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#8B98AD]">CLI Actions</div>
          <div
            className={`mt-2 text-sm font-semibold ${
              maldetReady ? 'text-[#22C55E]' : 'text-[#F59E0B]'
            }`}
          >
            {maldetReady ? 'Enabled' : 'Awaiting install'}
          </div>
          <div className="mt-1 text-xs text-[#8B98AD]">Restore, delete, and purge</div>
        </div>
      </section>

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
            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] opacity-90">
              {feedback.detail}
            </pre>
          )}
        </div>
      )}

      {/* Main content area */}
      {loading && !data ? (
        <div className="space-y-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-12 animate-pulse rounded-md border border-[#1F2A3D] bg-[#111827]"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 p-6 space-y-3">
          <p className="text-sm font-semibold text-[#FCA5A5]">Unable to load quarantine directory</p>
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
      ) : data && !data.available ? (
        <div className="rounded-lg border border-[#1F2A3D] bg-[#111827] px-6 py-12 text-center space-y-3">
          <h2 className="text-base font-semibold text-[#E5E9F0]">
            Quarantine directory not found on this host
          </h2>
          <p className="mx-auto max-w-lg text-sm leading-relaxed text-[#8B98AD]">
            {data.message ?? `Expected readable directory at ${data.quarantineDir}.`}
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
      ) : (
        <div className="space-y-4">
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
                placeholder="Filter by path, filename, or MD5..."
                className="w-full rounded-md border border-[#1F2A3D] bg-[#111827] py-2 pl-9 pr-3 text-sm text-[#E5E9F0] placeholder:text-[#5B687D] focus:border-[#38BDF8] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#111827] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#172033] whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                disabled={!maldetReady}
                onClick={() => setPending({ kind: 'purge' })}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs font-semibold text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/20 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Purge All (-p)</span>
              </button>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="rounded-lg border border-[#1F2A3D] bg-[#111827] px-6 py-12 text-center space-y-2">
              <h2 className="text-base font-semibold text-[#E5E9F0]">Quarantine is empty</h2>
              <p className="mx-auto max-w-md text-sm text-[#8B98AD]">
                Files isolated during scans or via the Quarantine action in Scan Reports will be
                listed here for review, restoration, or permanent deletion.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#1F2A3D] bg-[#111827]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1F2A3D] text-xs font-medium text-[#8B98AD]">
                    <th className="px-4 py-3">Original Path / File</th>
                    <th className="px-4 py-3 whitespace-nowrap">Owner / Mode</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Size</th>
                    <th className="px-4 py-3 whitespace-nowrap">Quarantined</th>
                    <th className="px-4 py-3 whitespace-nowrap">MD5</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F2A3D] text-xs">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#8B98AD]">
                        No quarantined files match your filter.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => (
                      <tr key={item.filename} className="align-top hover:bg-[#172033]/50">
                        <td className="px-4 py-3 max-w-[320px]">
                          <div className="font-mono text-[#E5E9F0] break-all">
                            {item.originalPath ?? item.filename}
                          </div>
                          {item.originalPath && (
                            <div className="mt-0.5 font-mono text-[11px] text-[#8B98AD] break-all">
                              {item.filename}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#CBD5E1] whitespace-nowrap">
                          {item.hasInfo
                            ? `${item.owner ?? '?'}:${item.group ?? '?'} · ${item.mode ?? '?'}`
                            : 'No .info'}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-right text-[#CBD5E1] whitespace-nowrap">
                          {formatBytes(item.sizeBytes)}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-[#8B98AD] whitespace-nowrap">
                          {formatDate(item.modifiedAt)}
                        </td>
                        <td
                          className="px-4 py-3 font-mono text-[#8B98AD] whitespace-nowrap"
                          title={item.md5 ?? undefined}
                        >
                          {item.md5 ? `${item.md5.slice(0, 10)}…` : '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              disabled={!maldetReady}
                              onClick={() => setPending({ kind: 'restore', item })}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#38BDF8] hover:underline disabled:opacity-40 disabled:no-underline cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              <span>Restore</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPending({ kind: 'delete', item })}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#FCA5A5] hover:underline cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Remediation CLI reference (always helpful on Ubuntu hosts) */}
      <section className="rounded-lg border border-[#1F2A3D] bg-[#111827] overflow-hidden">
        <div className="border-b border-[#1F2A3D] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#E5E9F0]">Remediation Command Reference</h2>
        </div>
        <div className="divide-y divide-[#1F2A3D]">
          {REFERENCE_COMMANDS.map((entry) => (
            <div
              key={entry.label}
              className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#CBD5E1]">{entry.label}</div>
                <code className="mt-0.5 block break-all font-mono text-xs text-[#8B98AD]">
                  {entry.cmd}
                </code>
              </div>
              <CopyButton text={entry.cmd} label="Copy" />
            </div>
          ))}
        </div>
      </section>

      {/* Confirmation dialogs */}
      <ConfirmDialog
        open={pending?.kind === 'restore'}
        title="Restore quarantined file?"
        description={
          pending?.kind === 'restore'
            ? `This calls maldet --restore to move ${pending.item.filename} back to ${pending.item.originalPath ?? 'its original path'}. Only restore files verified as false positives.`
            : ''
        }
        commandPreview={
          pending?.kind === 'restore'
            ? `sudo maldet --restore ${pending.item.quarantinePath}`
            : undefined
        }
        confirmLabel="Restore File"
        tone="primary"
        submitting={busy}
        onConfirm={handleConfirm}
        onCancel={() => setPending(null)}
      />

      <ConfirmDialog
        open={pending?.kind === 'delete'}
        title="Permanently delete quarantined file?"
        description={
          pending?.kind === 'delete'
            ? `This permanently deletes ${pending.item.filename} and its companion .info metadata file from disk. You will no longer be able to restore it.`
            : ''
        }
        commandPreview={
          pending?.kind === 'delete' ? `sudo rm -f ${pending.item.quarantinePath}` : undefined
        }
        confirmLabel="Delete Permanently"
        tone="danger"
        submitting={busy}
        onConfirm={handleConfirm}
        onCancel={() => setPending(null)}
      />

      <ConfirmDialog
        open={pending?.kind === 'purge'}
        title="Purge quarantine queue, logs, and cache?"
        description="This runs maldet --purge and permanently clears all quarantined files, scan session data, logs, and temporary cache files."
        commandPreview="sudo maldet --purge"
        confirmLabel="Purge All Data"
        tone="danger"
        requireText="PURGE"
        submitting={busy}
        onConfirm={handleConfirm}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}
