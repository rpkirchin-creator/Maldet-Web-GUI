import type { ScanRequestPayload } from './types.ts';

function shellQuoteIfNeeded(value: string): string {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) {
    return value;
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function buildMaldetArgs(payload: ScanRequestPayload): string[] {
  const args: string[] = [];

  if (payload.background) {
    args.push('-b');
  }

  if (payload.useClamscan) {
    args.push('-co', 'scan_clamscan=1');
  }

  if (payload.useYara) {
    args.push('-co', 'scan_yara=1');
  }

  if (payload.alertOnly) {
    args.push('-co', 'quarantine_hits=0');
  }

  const trimmedPath = payload.targetPath.trim();
  if (payload.mode === 'all') {
    args.push('-a', trimmedPath);
  } else {
    const days = Math.max(1, Math.min(365, Math.floor(Number(payload.recentDays) || 7)));
    args.push('-r', trimmedPath, String(days));
  }

  return args;
}

export function buildCommandPreview(
  payload: ScanRequestPayload,
  maldetBin = 'maldet',
  useSudo = true,
): string {
  const args = buildMaldetArgs(payload).map(shellQuoteIfNeeded);
  const bin = shellQuoteIfNeeded(maldetBin || 'maldet');
  const prefix = useSudo ? `sudo ${bin}` : bin;
  return `${prefix} ${args.join(' ')}`.trim();
}
