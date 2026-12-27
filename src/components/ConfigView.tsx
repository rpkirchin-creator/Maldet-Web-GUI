import { Loader2, RefreshCw, Save } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import type {
  ConfResponse,
  ConfSettingField,
  IgnoreListKey,
  IgnoreListResponse,
} from '../shared/types.ts';
import { CopyButton } from './CopyButton.tsx';

type ConfigTab = 'conf' | IgnoreListKey;

interface ConfigViewProps {
  confData: ConfResponse | null;
  loadingConf: boolean;
  confError: string | null;
  onRefreshConf: () => void;
  onSaveConf: (values: Record<string, string>) => Promise<void>;
  activeTab: ConfigTab;
  onChangeTab: (tab: ConfigTab) => void;
  ignoreData: IgnoreListResponse | null;
  loadingIgnore: boolean;
  ignoreError: string | null;
  onRefreshIgnore: (key: IgnoreListKey) => void;
  onSaveIgnore: (key: IgnoreListKey, content: string) => Promise<void>;
}

const TAB_LABELS: Array<{ id: ConfigTab; label: string }> = [
  { id: 'conf', label: 'conf.maldet' },
  { id: 'ignore_paths', label: 'ignore_paths' },
  { id: 'ignore_sigs', label: 'ignore_sigs' },
  { id: 'ignore_inotify', label: 'ignore_inotify' },
];

const IGNORE_HINTS: Record<IgnoreListKey, { title: string; description: string; example: string }> = {
  ignore_paths: {
    title: 'Excluded Paths (ignore_paths)',
    description:
      'One directory or regex pattern per line to skip during scans and real-time monitoring.',
    example: '/home/user/public_html/cache/\n/var/www/html/wp-content/uploads/tmp/',
  },
  ignore_sigs: {
    title: 'Whitelisted Signatures (ignore_sigs)',
    description:
      'One LMD signature ID per line to suppress when a rule causes verified false positives.',
    example: 'base64.inject.UnwantedSignatureName\nphp.cmdshell.falsepos',
  },
  ignore_inotify: {
    title: 'Inotify Exclusions (ignore_inotify)',
    description:
      'Exclude noisy temporary paths, sessions, or cache sockets from real-time inotify watches.',
    example: '/var/www/html/cache/\n/home/*/tmp/',
  },
};

export function ConfigView({
  confData,
  loadingConf,
  confError,
  onRefreshConf,
  onSaveConf,
  activeTab,
  onChangeTab,
  ignoreData,
  loadingIgnore,
  ignoreError,
  onRefreshIgnore,
  onSaveIgnore,
}: ConfigViewProps) {
  const [draftConf, setDraftConf] = useState<Record<string, string>>({});
  const [draftIgnore, setDraftIgnore] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!confData) return;
    const next: Record<string, string> = {};
    for (const field of confData.fields) {
      next[field.key] = field.value;
    }
    setDraftConf(next);
  }, [confData]);

  useEffect(() => {
    if (!ignoreData) return;
    setDraftIgnore(ignoreData.lines.join('\n'));
  }, [ignoreData]);

  useEffect(() => {
    setFeedback(null);
  }, [activeTab]);

  const groups: Array<ConfSettingField['group']> = [
    'Scanning',
    'Quarantine',
    'Alerts',
    'Updates',
    'Monitor',
  ];

  async function handleSaveConf(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveConf(draftConf);
      setFeedback({ tone: 'ok', message: 'Saved conf.maldet changes.' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Unable to save conf.maldet.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveIgnore(event: FormEvent) {
    event.preventDefault();
    if (activeTab === 'conf') return;
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveIgnore(activeTab, draftIgnore);
      setFeedback({ tone: 'ok', message: `Saved ${activeTab}.` });
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : `Unable to save ${activeTab}.`,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Configuration sections"
          className="inline-flex flex-wrap rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-1"
        >
          {TAB_LABELS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => onChangeTab(tab.id)}
              className={`rounded px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#172033] text-[#E5E9F0]'
                  : 'text-[#8B98AD] hover:text-[#E5E9F0]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            activeTab === 'conf' ? onRefreshConf() : onRefreshIgnore(activeTab)
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#111827] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#172033] whitespace-nowrap cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${(activeTab === 'conf' ? loadingConf : loadingIgnore) ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-md border px-4 py-3 text-xs ${
            feedback.tone === 'error'
              ? 'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#FCA5A5]'
              : 'border-[#22C55E]/30 bg-[#22C55E]/10 text-[#BBF7D0]'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {activeTab === 'conf' ? (
        <form onSubmit={handleSaveConf} className="space-y-6">
          {confError && (
            <div className="rounded-md border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FCA5A5]">
              {confError}
            </div>
          )}

          {confData && !confData.available && (
            <div className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/8 px-5 py-4 text-xs leading-relaxed text-[#CBD5E1]">
              <span className="font-semibold text-[#FCD34D]">Preview mode (read-only): </span>
              {confData.message} Default LMD keys are displayed below so you can plan configuration
              before installing on Ubuntu.
            </div>
          )}

          {confData && confData.available && !confData.writable && (
            <div className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/8 px-5 py-4 text-xs text-[#CBD5E1]">
              <span className="font-semibold text-[#FCD34D]">Read-only access: </span>
              The server process can read <code className="font-mono">{confData.confPath}</code> but
              cannot modify it. Edit via <code className="font-mono">sudo</code> or grant write
              permissions to save from the browser.
            </div>
          )}

          {groups.map((groupName) => {
            const fields = (confData?.fields ?? []).filter((f) => f.group === groupName);
            if (fields.length === 0) return null;
            return (
              <section
                key={groupName}
                className="rounded-lg border border-[#1F2A3D] bg-[#111827] overflow-hidden"
              >
                <div className="border-b border-[#1F2A3D] px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-[#E5E9F0]">{groupName}</h2>
                </div>
                <div className="divide-y divide-[#1F2A3D]">
                  {fields.map((field) => {
                    const value = draftConf[field.key] ?? field.value;
                    return (
                      <div
                        key={field.key}
                        className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2">
                            <span className="text-sm font-medium text-[#E5E9F0]">
                              {field.label}
                            </span>
                            <code className="font-mono text-[11px] text-[#8B98AD]">
                              {field.key}
                            </code>
                          </div>
                          <p className="mt-1 text-xs text-[#8B98AD]">{field.description}</p>
                        </div>

                        <div className="shrink-0 sm:w-56">
                          {field.type === 'boolean' ? (
                            <select
                              value={value}
                              onChange={(e) =>
                                setDraftConf((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3 py-2 font-mono text-xs text-[#E5E9F0] focus:border-[#38BDF8] focus:outline-none"
                            >
                              <option value="0">0 (Disabled)</option>
                              <option value="1">1 (Enabled)</option>
                            </select>
                          ) : field.type === 'select' ? (
                            <select
                              value={value}
                              onChange={(e) =>
                                setDraftConf((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3 py-2 font-mono text-xs text-[#E5E9F0] focus:border-[#38BDF8] focus:outline-none"
                            >
                              {(field.options ?? []).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type={field.type === 'number' ? 'number' : 'text'}
                              min={field.min}
                              max={field.max}
                              value={value}
                              onChange={(e) =>
                                setDraftConf((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3 py-2 font-mono text-xs tabular-nums text-[#E5E9F0] focus:border-[#38BDF8] focus:outline-none"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={!confData?.writable || saving}
              className="inline-flex items-center gap-2 rounded-md bg-[#38BDF8] px-4 py-2.5 text-sm font-semibold text-[#0B0F17] hover:bg-[#0EA5E9] disabled:bg-[#172033] disabled:text-[#64748B] disabled:cursor-not-allowed cursor-pointer"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{saving ? 'Saving...' : 'Save conf.maldet'}</span>
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleSaveIgnore} className="space-y-5">
          {ignoreError && (
            <div className="rounded-md border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FCA5A5]">
              {ignoreError}
            </div>
          )}

          <section className="rounded-lg border border-[#1F2A3D] bg-[#111827] p-6 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[#E5E9F0]">
                  {IGNORE_HINTS[activeTab].title}
                </h2>
                <p className="text-xs text-[#8B98AD]">{IGNORE_HINTS[activeTab].description}</p>
                <div className="font-mono text-xs text-[#8B98AD]">
                  {ignoreData?.path ?? `/usr/local/maldetect/${activeTab}`}
                </div>
              </div>
              <CopyButton text={draftIgnore || IGNORE_HINTS[activeTab].example} label="Copy List" />
            </div>

            {ignoreData && !ignoreData.available && (
              <div className="rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/8 px-4 py-3 text-xs text-[#CBD5E1]">
                {ignoreData.message}
              </div>
            )}

            <textarea
              rows={12}
              value={draftIgnore}
              onChange={(e) => setDraftIgnore(e.target.value)}
              placeholder={IGNORE_HINTS[activeTab].example}
              className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-4 font-mono text-xs leading-relaxed text-[#E5E9F0] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-xs tabular-nums text-[#8B98AD]">
                {draftIgnore
                  .split(/\r?\n/)
                  .map((l) => l.trim())
                  .filter(Boolean).length}{' '}
                entries
              </span>
              <button
                type="submit"
                disabled={!ignoreData?.writable || saving}
                className="inline-flex items-center gap-2 rounded-md bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#0B0F17] hover:bg-[#0EA5E9] disabled:bg-[#172033] disabled:text-[#64748B] disabled:cursor-not-allowed cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{saving ? 'Saving...' : `Save ${activeTab}`}</span>
              </button>
            </div>
          </section>
        </form>
      )}
    </div>
  );
}
