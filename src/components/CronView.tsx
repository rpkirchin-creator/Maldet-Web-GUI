import { Loader2, RefreshCw, Save, Trash2 } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { buildMaldetArgs } from '../shared/commandBuilder.ts';
import type {
  CronStatusResponse,
  CustomCronPayload,
  HostEnvironment,
  ScanMode,
} from '../shared/types.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { CopyButton } from './CopyButton.tsx';

interface CronViewProps {
  environment: HostEnvironment | null;
  data: CronStatusResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onSaveCustomCron: (payload: CustomCronPayload) => Promise<{ ok: boolean; path: string; content: string }>;
  onDeleteCustomCron: () => Promise<void>;
}

const PRESETS: Array<{ label: string; min: string; hour: string; dom: string; month: string; dow: string }> = [
  { label: 'Daily 02:30', min: '30', hour: '2', dom: '*', month: '*', dow: '*' },
  { label: 'Every 6 hours', min: '0', hour: '*/6', dom: '*', month: '*', dow: '*' },
  { label: 'Weekly Sun 03:00', min: '0', hour: '3', dom: '*', month: '*', dow: '0' },
  { label: 'Hourly', min: '15', hour: '*', dom: '*', month: '*', dow: '*' },
];

export function CronView({
  environment,
  data,
  loading,
  error,
  onRefresh,
  onSaveCustomCron,
  onDeleteCustomCron,
}: CronViewProps) {
  const defaultRoot = environment?.existingRoots[0] ?? environment?.allowedRoots[0] ?? '/var/www';

  const [minute, setMinute] = useState('30');
  const [hour, setHour] = useState('2');
  const [dayOfMonth, setDayOfMonth] = useState('*');
  const [month, setMonth] = useState('*');
  const [dayOfWeek, setDayOfWeek] = useState('*');
  const [mode, setMode] = useState<ScanMode>('recent');
  const [targetPath, setTargetPath] = useState(defaultRoot);
  const [recentDays, setRecentDays] = useState('1');
  const [alertOnly, setAlertOnly] = useState(true);
  const [useClamscan, setUseClamscan] = useState(true);
  const [useYara, setUseYara] = useState(false);
  const [expandedFile, setExpandedFile] = useState<string | null>('daily');

  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; message: string } | null>(null);

  const generatedContent = useMemo(() => {
    const args = buildMaldetArgs({
      mode,
      targetPath: targetPath.trim() || defaultRoot,
      recentDays: Math.max(1, Math.min(365, Number.parseInt(recentDays, 10) || 1)),
      background: true,
      useClamscan,
      useYara,
      alertOnly,
    }).join(' ');
    return [
      '# Managed by Maldet-Web-GUI — custom scheduled scan',
      'SHELL=/bin/sh',
      'PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin',
      `${minute.trim() || '*'} ${hour.trim() || '*'} ${dayOfMonth.trim() || '*'} ${month.trim() || '*'} ${dayOfWeek.trim() || '*'} root /usr/local/sbin/maldet ${args} >/dev/null 2>&1`,
    ].join('\n');
  }, [minute, hour, dayOfMonth, month, dayOfWeek, mode, targetPath, defaultRoot, recentDays, alertOnly, useClamscan, useYara]);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const result = await onSaveCustomCron({
        minute: minute.trim(),
        hour: hour.trim(),
        dayOfMonth: dayOfMonth.trim(),
        month: month.trim(),
        dayOfWeek: dayOfWeek.trim(),
        mode,
        targetPath: targetPath.trim(),
        recentDays: Number.parseInt(recentDays, 10) || 1,
        alertOnly,
        useClamscan,
        useYara,
      });
      setFeedback({ tone: 'ok', message: `Saved schedule to ${result.path}.` });
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Unable to save custom cron file.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    setFeedback(null);
    try {
      await onDeleteCustomCron();
      setConfirmDeleteOpen(false);
      setFeedback({ tone: 'ok', message: 'Removed /etc/cron.d/maldet-custom.' });
    } catch (err) {
      setConfirmDeleteOpen(false);
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Unable to remove custom cron file.',
      });
    } finally {
      setSaving(false);
    }
  }

  const customEntry = data?.files.find((f) => f.id === 'custom');

  return (
    <div className="space-y-8">
      {/* Existing cron files */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#E5E9F0]">Host Cron Entries</h2>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#111827] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:bg-[#172033] whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>

        {error && (
          <div className="rounded-md border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FCA5A5]">
            {error}
          </div>
        )}

        <div className="rounded-lg border border-[#1F2A3D] bg-[#111827] divide-y divide-[#1F2A3D]">
          {(data?.files ?? []).map((file) => {
            const isOpen = expandedFile === file.id;
            return (
              <div key={file.id} className="p-5 space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span className="text-sm font-semibold text-[#E5E9F0]">{file.label}</span>
                      <span aria-hidden="true" className="text-[#324461]">
                        ·
                      </span>
                      <span className={file.exists ? 'text-[#22C55E]' : 'text-[#8B98AD]'}>
                        {file.exists ? (file.readable ? 'Installed' : 'Present (unreadable)') : 'Not found'}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-xs text-[#8B98AD]">{file.path}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {file.readable && file.content && (
                      <>
                        <CopyButton text={file.content} label="Copy" />
                        <button
                          type="button"
                          onClick={() => setExpandedFile(isOpen ? null : file.id)}
                          className="text-xs font-medium text-[#38BDF8] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          {isOpen ? 'Hide Script' : 'View Script'}
                        </button>
                      </>
                    )}
                    {file.id === 'custom' && file.exists && (
                      <button
                        type="button"
                        disabled={!file.writable || saving}
                        onClick={() => setConfirmDeleteOpen(true)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#FCA5A5] hover:underline disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>

                {isOpen && file.readable && file.content && (
                  <pre className="max-h-60 overflow-auto rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-4 font-mono text-xs leading-relaxed text-[#CBD5E1]">
                    {file.content}
                  </pre>
                )}
              </div>
            );
          })}
          {!data && !loading && (
            <div className="p-6 text-xs text-[#8B98AD]">Cron status unavailable.</div>
          )}
        </div>
      </section>

      {/* Custom Cron Builder */}
      <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 rounded-lg border border-[#1F2A3D] bg-[#111827] p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#E5E9F0]">Custom Scheduled Scan</h2>
            <p className="mt-1 text-xs text-[#8B98AD]">
              Generates a clean <code className="font-mono text-[#CBD5E1]">/etc/cron.d/maldet-custom</code>{' '}
              entry. Auto signature updates (<code className="font-mono text-[#CBD5E1]">maldet-sigup</code>)
              are controlled by <code className="font-mono text-[#CBD5E1]">sigup_interval</code> in Config &amp; Ignores.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[#8B98AD]">
            <span>Presets:</span>
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setMinute(preset.min);
                  setHour(preset.hour);
                  setDayOfMonth(preset.dom);
                  setMonth(preset.month);
                  setDayOfWeek(preset.dow);
                }}
                className="font-medium text-[#CBD5E1] underline decoration-[#1F2A3D] underline-offset-4 hover:text-[#38BDF8] cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-5 gap-2.5">
            {[
              ['Minute', minute, setMinute],
              ['Hour', hour, setHour],
              ['Day (M)', dayOfMonth, setDayOfMonth],
              ['Month', month, setMonth],
              ['Day (W)', dayOfWeek, setDayOfWeek],
            ].map(([label, val, setter]) => (
              <label key={label as string} className="space-y-1 text-xs">
                <span className="block text-[#8B98AD] whitespace-nowrap">{label as string}</span>
                <input
                  type="text"
                  value={val as string}
                  onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                  className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-2.5 py-2 font-mono text-sm tabular-nums text-center text-[#E5E9F0] focus:border-[#38BDF8] focus:outline-none"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="sm:col-span-2 space-y-1 text-xs">
              <span className="block text-[#CBD5E1]">Target Path</span>
              <input
                type="text"
                value={targetPath}
                onChange={(e) => setTargetPath(e.target.value)}
                className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3 py-2 font-mono text-xs text-[#E5E9F0] focus:border-[#38BDF8] focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="block text-[#CBD5E1]">Scan Mode</span>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as ScanMode)}
                className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3 py-2 text-xs text-[#E5E9F0] focus:border-[#38BDF8] focus:outline-none"
              >
                <option value="recent">Recent (-r)</option>
                <option value="all">Full (-a)</option>
              </select>
            </label>
          </div>

          {mode === 'recent' && (
            <label className="block w-36 space-y-1 text-xs">
              <span className="block text-[#CBD5E1]">Lookback Days</span>
              <input
                type="number"
                min={1}
                max={365}
                value={recentDays}
                onChange={(e) => setRecentDays(e.target.value)}
                className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3 py-2 font-mono text-sm tabular-nums text-[#E5E9F0] focus:border-[#38BDF8] focus:outline-none"
              />
            </label>
          )}

          <div className="flex flex-wrap gap-5 pt-1 text-xs text-[#CBD5E1]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={alertOnly}
                onChange={(e) => setAlertOnly(e.target.checked)}
                className="h-4 w-4 accent-[#38BDF8]"
              />
              <span>Alert only</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useClamscan}
                onChange={(e) => setUseClamscan(e.target.checked)}
                className="h-4 w-4 accent-[#38BDF8]"
              />
              <span>Use ClamAV</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useYara}
                onChange={(e) => setUseYara(e.target.checked)}
                className="h-4 w-4 accent-[#38BDF8]"
              />
              <span>Enable YARA</span>
            </label>
          </div>

          {feedback && (
            <div
              role={feedback.tone === 'error' ? 'alert' : 'status'}
              className={`rounded-md border px-3.5 py-2.5 text-xs ${
                feedback.tone === 'error'
                  ? 'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#FCA5A5]'
                  : 'border-[#22C55E]/30 bg-[#22C55E]/10 text-[#BBF7D0]'
              }`}
            >
              {feedback.message}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between rounded-lg border border-[#1F2A3D] bg-[#111827] p-6 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#E5E9F0]">Generated Cron File</h3>
              <CopyButton text={generatedContent} label="Copy File" />
            </div>
            <pre className="overflow-x-auto rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-4 font-mono text-xs leading-relaxed text-[#E5E9F0] whitespace-pre-wrap break-all">
              {generatedContent}
            </pre>
            <div className="text-xs text-[#8B98AD]">
              Install manually via:{' '}
              <code className="font-mono text-[#CBD5E1]">
                sudo tee /etc/cron.d/maldet-custom
              </code>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="submit"
              disabled={!customEntry?.writable || saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#38BDF8] px-4 py-2.5 text-sm font-semibold text-[#0B0F17] hover:bg-[#0EA5E9] disabled:bg-[#172033] disabled:text-[#64748B] disabled:cursor-not-allowed cursor-pointer"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{saving ? 'Saving...' : 'Save to /etc/cron.d/maldet-custom'}</span>
            </button>
            {!customEntry?.writable && (
              <p className="text-xs text-[#8B98AD]">
                This server process does not have write access to{' '}
                <code className="font-mono">/etc/cron.d</code>. Copy the generated file and install
                it with <code className="font-mono">sudo</code>.
              </p>
            )}
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Remove custom scheduled scan?"
        description="Deletes /etc/cron.d/maldet-custom. Built-in /etc/cron.daily/maldet and maldet-sigup jobs are untouched."
        commandPreview="sudo rm -f /etc/cron.d/maldet-custom"
        confirmLabel="Remove Schedule"
        tone="danger"
        submitting={saving}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
