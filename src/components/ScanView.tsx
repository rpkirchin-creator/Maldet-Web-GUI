import { AlertTriangle, Loader2, Play, RefreshCw, Terminal } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { buildCommandPreview, buildMaldetArgs } from '../shared/commandBuilder.ts';
import type {
  HostEnvironment,
  NavSection,
  ScanMode,
  ScanRequestPayload,
} from '../shared/types.ts';
import { CopyButton } from './CopyButton.tsx';

interface ScanViewProps {
  environment: HostEnvironment | null;
  loadingEnv: boolean;
  onRefreshEnv: () => void;
  hasRunningScan: boolean;
  submitting: boolean;
  submitError: string | null;
  onLaunchScan: (payload: ScanRequestPayload) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

export function ScanView({
  environment,
  loadingEnv,
  onRefreshEnv,
  hasRunningScan,
  submitting,
  submitError,
  onLaunchScan,
  onNavigate,
}: ScanViewProps) {
  const defaultPath = environment?.existingRoots[0] ?? environment?.allowedRoots[0] ?? '/var/www';

  const [mode, setMode] = useState<ScanMode>('recent');
  const [targetPath, setTargetPath] = useState(defaultPath);
  const [recentDays, setRecentDays] = useState('7');
  const [background, setBackground] = useState(false);
  const [useClamscan, setUseClamscan] = useState(false);
  const [useYara, setUseYara] = useState(false);
  const [alertOnly, setAlertOnly] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);

  const parsedDays = Number.parseInt(recentDays, 10);
  const validDays = Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 365;

  const payload: ScanRequestPayload = useMemo(
    () => ({
      mode,
      targetPath: targetPath.trim() || defaultPath,
      recentDays: validDays ? parsedDays : 7,
      background,
      useClamscan,
      useYara,
      alertOnly,
    }),
    [mode, targetPath, defaultPath, validDays, parsedDays, background, useClamscan, useYara, alertOnly],
  );

  const maldetBinLabel = environment?.maldetPath ?? 'maldet';
  const commandPreview = useMemo(
    () => buildCommandPreview(payload, maldetBinLabel, !environment?.isRoot),
    [payload, maldetBinLabel, environment?.isRoot],
  );
  const argsPreview = useMemo(() => buildMaldetArgs(payload), [payload]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLocalError(null);

    const trimmed = targetPath.trim();
    if (!trimmed.startsWith('/')) {
      setLocalError('Enter an absolute directory path starting with /.');
      return;
    }
    if (mode === 'recent' && !validDays) {
      setLocalError('Recent scan window must be a whole number between 1 and 365 days.');
      return;
    }

    await onLaunchScan({
      ...payload,
      targetPath: trimmed,
    });
  }

  const maldetReady = environment?.maldetAvailable ?? false;

  return (
    <div className="space-y-8">
      {/* Host readiness summary strip (flat single-elevation panel with hairlines) */}
      <section aria-label="Host readiness">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#1F2A3D] rounded-lg border border-[#1F2A3D] bg-[#111827]">
          <div className="p-5">
            <div className="text-xs font-medium text-[#8B98AD]">maldet Binary</div>
            <div
              className={`mt-2 text-sm font-semibold ${
                loadingEnv
                  ? 'text-[#8B98AD]'
                  : environment?.maldetAvailable
                    ? 'text-[#22C55E]'
                    : 'text-[#F59E0B]'
              }`}
            >
              {loadingEnv
                ? 'Checking...'
                : environment?.maldetAvailable
                  ? 'Installed'
                  : 'Not installed'}
            </div>
            <div className="mt-1 truncate font-mono text-xs text-[#8B98AD]">
              {environment?.maldetPath ?? 'Expected /usr/local/sbin/maldet'}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-[#8B98AD]">ClamAV Engine</div>
            <div
              className={`mt-2 text-sm font-semibold ${
                loadingEnv
                  ? 'text-[#8B98AD]'
                  : environment?.clamscanAvailable
                    ? 'text-[#22C55E]'
                    : 'text-[#CBD5E1]'
              }`}
            >
              {loadingEnv
                ? 'Checking...'
                : environment?.clamscanAvailable
                  ? 'Available'
                  : 'Not found'}
            </div>
            <div className="mt-1 text-xs text-[#8B98AD]">Optional scan accelerator</div>
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-[#8B98AD]">YARA Rules</div>
            <div
              className={`mt-2 text-sm font-semibold ${
                loadingEnv
                  ? 'text-[#8B98AD]'
                  : environment?.yaraAvailable
                    ? 'text-[#22C55E]'
                    : 'text-[#CBD5E1]'
              }`}
            >
              {loadingEnv
                ? 'Checking...'
                : environment?.yaraAvailable
                  ? 'Available'
                  : 'Not found'}
            </div>
            <div className="mt-1 text-xs text-[#8B98AD]">Optional pattern matching</div>
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-[#8B98AD]">Session Reports</div>
            <div className="mt-2 font-mono text-sm font-semibold tabular-nums text-[#E5E9F0]">
              {loadingEnv
                ? '—'
                : environment?.sessReadable
                  ? `${environment.reportCount} stored`
                  : 'Unavailable'}
            </div>
            <div className="mt-1 truncate font-mono text-xs text-[#8B98AD]">
              {environment?.baseDir ? `${environment.baseDir}/sess` : '/usr/local/maldetect/sess'}
            </div>
          </div>
        </div>
      </section>

      {/* Honest missing-binary banner when running on a host without maldet */}
      {!loadingEnv && environment && !environment.maldetAvailable && (
        <div className="flex flex-col gap-4 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/8 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#FCD34D]">
                Linux Malware Detect is not installed on this host
              </p>
              <p className="text-xs leading-relaxed text-[#CBD5E1]">
                You can configure scan targets below and copy the generated{' '}
                <code className="font-mono text-[#E5E9F0]">maldet</code> command immediately. Once
                installed on your Ubuntu server, this console will launch real scans and parse
                session reports directly.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefreshEnv}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#172033] px-3 py-2 text-xs font-medium text-[#E5E9F0] transition-colors hover:bg-[#1E2A42] whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Recheck Host</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('setup')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-3.5 py-2 text-xs font-semibold text-[#0B0F17] transition-colors hover:bg-[#0EA5E9] whitespace-nowrap cursor-pointer"
            >
              <span>Ubuntu Setup</span>
            </button>
          </div>
        </div>
      )}

      {/* Main 2-column scan launcher & command preview */}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between rounded-lg border border-[#1F2A3D] bg-[#111827] p-6 space-y-6">
          <div className="space-y-6">
            <div>
              <h2 className="text-base font-semibold text-[#E5E9F0]">Scan Parameters</h2>
              <p className="mt-1 text-xs text-[#8B98AD]">
                Run a full directory scan (<code className="font-mono text-[#CBD5E1]">-a</code>) or
                limit scanning to recently modified files (
                <code className="font-mono text-[#CBD5E1]">-r</code>).
              </p>
            </div>

            {/* Interactive mode switch */}
            <div>
              <span className="mb-2 block text-xs font-medium text-[#CBD5E1]">Scan Mode</span>
              <div
                role="tablist"
                aria-label="Scan mode"
                className="inline-flex rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'recent'}
                  onClick={() => setMode('recent')}
                  className={`rounded px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'recent'
                      ? 'bg-[#172033] text-[#E5E9F0]'
                      : 'text-[#8B98AD] hover:text-[#E5E9F0]'
                  }`}
                >
                  Recent Files (-r)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'all'}
                  onClick={() => setMode('all')}
                  className={`rounded px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'all'
                      ? 'bg-[#172033] text-[#E5E9F0]'
                      : 'text-[#8B98AD] hover:text-[#E5E9F0]'
                  }`}
                >
                  Full Directory (-a)
                </button>
              </div>
            </div>

            {/* Target path input */}
            <div>
              <label
                htmlFor="scan-target-path"
                className="mb-2 block text-xs font-medium text-[#CBD5E1]"
              >
                Target Directory Path
              </label>
              <input
                id="scan-target-path"
                type="text"
                value={targetPath}
                onChange={(e) => {
                  setTargetPath(e.target.value);
                  setLocalError(null);
                }}
                placeholder="/var/www/html"
                className="w-full rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3.5 py-2.5 font-mono text-sm text-[#E5E9F0] placeholder:text-[#5B687D] focus:border-[#38BDF8] focus:outline-none"
              />
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#8B98AD]">
                <span>Allowed roots:</span>
                {(environment?.allowedRoots ?? ['/var/www', '/home', '/tmp']).map((root) => (
                  <button
                    key={root}
                    type="button"
                    onClick={() => {
                      setTargetPath(root);
                      setLocalError(null);
                    }}
                    className="font-mono text-[#CBD5E1] underline decoration-[#1F2A3D] underline-offset-4 transition-colors hover:text-[#38BDF8] hover:decoration-[#38BDF8] cursor-pointer"
                  >
                    {root}
                  </button>
                ))}
              </div>
            </div>

            {/* Recent window days */}
            {mode === 'recent' && (
              <div>
                <label
                  htmlFor="scan-recent-days"
                  className="mb-2 block text-xs font-medium text-[#CBD5E1]"
                >
                  Modified Within (Days)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    id="scan-recent-days"
                    type="number"
                    min={1}
                    max={365}
                    step={1}
                    value={recentDays}
                    onChange={(e) => {
                      setRecentDays(e.target.value);
                      setLocalError(null);
                    }}
                    className="w-28 rounded-md border border-[#1F2A3D] bg-[#0B0F17] px-3.5 py-2 font-mono text-sm tabular-nums text-[#E5E9F0] focus:border-[#38BDF8] focus:outline-none"
                  />
                  <div className="flex items-center gap-2 text-xs text-[#8B98AD]">
                    <span>Presets:</span>
                    {[1, 7, 14, 30].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setRecentDays(String(preset));
                          setLocalError(null);
                        }}
                        className={`font-mono tabular-nums transition-colors cursor-pointer ${
                          parsedDays === preset
                            ? 'text-[#38BDF8] underline underline-offset-4'
                            : 'text-[#CBD5E1] hover:text-[#E5E9F0]'
                        }`}
                      >
                        {preset}d
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Runtime flag overrides */}
            <div className="border-t border-[#1F2A3D] pt-5">
              <span className="mb-3 block text-xs font-medium text-[#CBD5E1]">
                Runtime Options
              </span>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex items-start gap-2.5 text-sm text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertOnly}
                    onChange={(e) => setAlertOnly(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-[#324461] bg-[#0B0F17] accent-[#38BDF8]"
                  />
                  <span>
                    <span className="block font-medium text-[#E5E9F0]">Alert only</span>
                    <span className="block text-xs text-[#8B98AD]">
                      Pass <code className="font-mono">quarantine_hits=0</code>
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-sm text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={background}
                    onChange={(e) => setBackground(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-[#324461] bg-[#0B0F17] accent-[#38BDF8]"
                  />
                  <span>
                    <span className="block font-medium text-[#E5E9F0]">Background mode</span>
                    <span className="block text-xs text-[#8B98AD]">
                      Add <code className="font-mono">-b</code> for large trees
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-sm text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useClamscan}
                    onChange={(e) => setUseClamscan(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-[#324461] bg-[#0B0F17] accent-[#38BDF8]"
                  />
                  <span>
                    <span className="block font-medium text-[#E5E9F0]">Use ClamAV engine</span>
                    <span className="block text-xs text-[#8B98AD]">
                      Pass <code className="font-mono">scan_clamscan=1</code>
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-sm text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useYara}
                    onChange={(e) => setUseYara(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-[#324461] bg-[#0B0F17] accent-[#38BDF8]"
                  />
                  <span>
                    <span className="block font-medium text-[#E5E9F0]">Enable YARA rules</span>
                    <span className="block text-xs text-[#8B98AD]">
                      Pass <code className="font-mono">scan_yara=1</code>
                    </span>
                  </span>
                </label>
              </div>
            </div>
          </div>

          {(localError || submitError) && (
            <div
              role="alert"
              className="rounded-md border border-[#EF4444]/30 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs text-[#FCA5A5]"
            >
              {localError || submitError}
            </div>
          )}
        </div>

        {/* Right column: CLI Command Preview & Launch */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-lg border border-[#1F2A3D] bg-[#111827] p-6">
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[#8B98AD]" aria-hidden="true" />
                <h2 className="text-base font-semibold text-[#E5E9F0]">Generated Command</h2>
              </div>
              <CopyButton text={commandPreview} label="Copy Command" />
            </div>

            <pre className="overflow-x-auto rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-4 font-mono text-[13px] leading-relaxed text-[#E5E9F0] whitespace-pre-wrap break-all">
              {commandPreview}
            </pre>

            <div className="space-y-2 border-t border-[#1F2A3D] pt-4 text-xs">
              <div className="flex items-center justify-between text-[#8B98AD]">
                <span>Execution mode</span>
                <span className="font-mono text-[#CBD5E1]">
                  {background ? 'background (-b)' : 'foreground'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#8B98AD]">
                <span>Argument count</span>
                <span className="font-mono tabular-nums text-[#CBD5E1]">
                  {argsPreview.length} args (no shell)
                </span>
              </div>
              <div className="flex items-center justify-between text-[#8B98AD]">
                <span>Quarantine override</span>
                <span className="font-mono text-[#CBD5E1]">
                  {alertOnly ? 'alert only' : 'conf.maldet default'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#8B98AD]">
                <span>Host execution</span>
                <span className={maldetReady ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
                  {maldetReady ? 'Ready' : 'Awaiting install'}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-8 space-y-3">
            <button
              type="submit"
              disabled={!maldetReady || hasRunningScan || submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#38BDF8] px-4 py-2.5 text-sm font-semibold text-[#0B0F17] transition-colors duration-150 hover:bg-[#0EA5E9] disabled:bg-[#172033] disabled:text-[#64748B] disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Starting scan...'
                  : hasRunningScan
                    ? 'Scan Currently Running'
                    : 'Start Scan'}
              </span>
            </button>

            <p className="text-xs leading-relaxed text-[#8B98AD]">
              {hasRunningScan
                ? 'Open Active Scan to inspect live output or stop the running job.'
                : maldetReady
                  ? 'Executed directly via exec/spawn without shell interpolation. Paths are verified against MALDET_ALLOWED_ROOTS.'
                  : 'Copy the generated command to run via SSH, or install maldet using the Ubuntu Setup guide.'}
            </p>
          </div>
        </div>
      </form>
    </div>
  );
}
