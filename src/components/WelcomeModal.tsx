import { ArrowRight, CheckCircle2, ExternalLink, Loader2, RefreshCw, Shield, XCircle } from 'lucide-react';
import type { HostEnvironment } from '../shared/types.ts';
import { CopyButton } from './CopyButton.tsx';

const MALDET_REPO_URL = 'https://github.com/rfxn/linux-malware-detect.git';
const INSTALL_SNIPPET = `sudo apt update && sudo apt install -y git inotify-tools clamav clamav-daemon
git clone ${MALDET_REPO_URL}
cd linux-malware-detect
sudo ./install.sh
sudo maldet --update-ver && sudo maldet --update-sigs`;

interface WelcomeModalProps {
  open: boolean;
  environment: HostEnvironment | null;
  loading: boolean;
  onRecheck: () => void;
  onStartApp: () => void;
}

export function WelcomeModal({
  open,
  environment,
  loading,
  onRecheck,
  onStartApp,
}: WelcomeModalProps) {
  if (!open) return null;

  const baseDir = environment?.baseDir ?? '/usr/local/maldetect';
  const setupChecks = [
    {
      label: 'maldet executable',
      path: environment?.maldetPath ?? '/usr/local/sbin/maldet',
      ok: Boolean(environment?.maldetAvailable),
      note: environment?.maldetVersion ? `v${environment.maldetVersion}` : undefined,
    },
    {
      label: 'Configuration file',
      path: `${baseDir}/conf.maldet`,
      ok: Boolean(environment?.confReadable),
      note: environment?.confReadable
        ? environment.confWritable
          ? 'read/write'
          : 'read-only'
        : undefined,
    },
    {
      label: 'Session reports directory',
      path: environment?.sessDir ?? `${baseDir}/sess`,
      ok: Boolean(environment?.sessReadable),
      note: environment?.sessReadable ? `${environment.reportCount} reports` : undefined,
    },
    {
      label: 'Quarantine directory',
      path: environment?.quarantineDir ?? `${baseDir}/quarantine`,
      ok: Boolean(environment?.quarantineReadable),
      note: environment?.quarantineReadable
        ? `${environment.quarantineCount} isolated`
        : undefined,
    },
    {
      label: 'Event log file',
      path: environment?.eventLogPath ?? `${baseDir}/event_log`,
      ok: Boolean(environment?.logReadable),
    },
    {
      label: 'inotify-tools (real-time monitor)',
      path: 'inotifywait',
      ok: Boolean(environment?.inotifyAvailable),
    },
    {
      label: 'ClamAV engine (optional)',
      path: 'clamscan',
      ok: Boolean(environment?.clamscanAvailable),
    },
    {
      label: 'YARA scanner (optional)',
      path: 'yara',
      ok: Boolean(environment?.yaraAvailable),
    },
  ];

  const maldetInstalled = Boolean(environment?.maldetAvailable);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-[2px]" aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-modal-title"
        className="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[#1F2A3D] bg-[#111827] shadow-2xl shadow-black/60"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#1F2A3D] px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[#1F2A3D] bg-[#0B0F17] text-[#38BDF8] shrink-0">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1
                id="welcome-modal-title"
                className="font-[Plus_Jakarta_Sans] text-lg font-semibold tracking-tight text-[#E5E9F0]"
              >
                Maldet-Web-GUI
              </h1>
              <p className="mt-0.5 text-xs text-[#8B98AD]">
                Ubuntu web interface for Linux Malware Detect (LMD)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRecheck}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#172033] px-3 py-1.5 text-xs font-medium text-[#E5E9F0] transition-colors hover:bg-[#1E2A42] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Recheck</span>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Official maldet Git reference */}
          <div className="rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#CBD5E1]">
                Official Linux Malware Detect Repository
              </span>
              <div className="flex items-center gap-2">
                <CopyButton text={MALDET_REPO_URL} label="Copy URL" />
                <a
                  href="https://github.com/rfxn/linux-malware-detect"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-[#1F2A3D] bg-[#172033] px-3 py-1.5 text-xs font-medium text-[#38BDF8] transition-colors hover:bg-[#1E2A42] whitespace-nowrap"
                >
                  <span>Open GitHub</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>
            <div className="break-all font-mono text-xs text-[#8B98AD]">{MALDET_REPO_URL}</div>
          </div>

          {/* Live host setup files status */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#CBD5E1]">
                Installed Setup Files on{' '}
                <code className="font-mono text-[#E5E9F0]">
                  {environment?.hostname ?? 'this host'}
                </code>
              </span>
              <span
                className={`font-semibold ${
                  loading && !environment
                    ? 'text-[#8B98AD]'
                    : maldetInstalled
                      ? 'text-[#22C55E]'
                      : 'text-[#F59E0B]'
                }`}
              >
                {loading && !environment
                  ? 'Checking host...'
                  : maldetInstalled
                    ? 'maldet installed'
                    : 'maldet not installed yet'}
              </span>
            </div>

            <div className="rounded-md border border-[#1F2A3D] bg-[#0B0F17] divide-y divide-[#1F2A3D]">
              {setupChecks.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {loading && !environment ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#64748B] shrink-0" />
                    ) : item.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E] shrink-0" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-[#64748B] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <span className="text-[#E5E9F0]">{item.label}</span>
                      <span className="ml-2 hidden sm:inline font-mono text-[11px] text-[#64748B]">
                        {item.path}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[11px] whitespace-nowrap shrink-0 ${
                      item.ok ? 'text-[#22C55E]' : 'text-[#8B98AD]'
                    }`}
                  >
                    {loading && !environment ? '—' : item.ok ? item.note ?? 'Found' : 'Missing'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Copyable quick-install snippet when maldet isn't installed */}
          {!loading && environment && !maldetInstalled && (
            <div className="space-y-2 rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/8 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#FCD34D]">
                  Quick Install on Ubuntu / Debian
                </span>
                <CopyButton text={INSTALL_SNIPPET} label="Copy Commands" />
              </div>
              <pre className="overflow-x-auto rounded border border-[#1F2A3D] bg-[#0B0F17] p-3 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
                {INSTALL_SNIPPET}
              </pre>
            </div>
          )}
        </div>

        {/* Footer with Start App button */}
        <div className="flex flex-col gap-3 border-t border-[#1F2A3D] bg-[#0D131F] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-[#8B98AD]">
            {maldetInstalled
              ? 'All detected LMD files are ready to inspect and run.'
              : 'You can start the app now to build commands and review setup steps.'}
          </span>
          <button
            type="button"
            autoFocus
            onClick={onStartApp}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#38BDF8] px-5 py-2.5 text-sm font-semibold text-[#0B0F17] transition-colors hover:bg-[#0EA5E9] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Start App</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
