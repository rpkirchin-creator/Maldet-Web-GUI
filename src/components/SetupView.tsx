import type { HostEnvironment } from '../shared/types.ts';
import { CopyButton } from './CopyButton.tsx';

interface SetupViewProps {
  environment: HostEnvironment | null;
}

const INSTALL_CMD = `sudo apt update && sudo apt install -y git inotify-tools clamav clamav-daemon
git clone https://github.com/rfxn/linux-malware-detect.git
cd linux-malware-detect
sudo ./install.sh
sudo maldet --update-ver
sudo maldet --update`;

const SUDOERS_CMD = `# Run via: sudo visudo -f /etc/sudoers.d/maldet-web-gui
# Replace "maldetgui" with the dedicated non-root user running Node.js
maldetgui ALL=(root) NOPASSWD: /usr/local/sbin/maldet -a *, /usr/local/sbin/maldet -r *, /usr/local/sbin/maldet -b *, /usr/local/sbin/maldet --quarantine *, /usr/local/sbin/maldet --clean *, /usr/local/sbin/maldet --restore *, /usr/local/sbin/maldet --purge, /usr/local/sbin/maldet --monitor *, /usr/local/sbin/maldet --kill-monitor, /usr/local/sbin/maldet --update-sigs, /usr/local/sbin/maldet --update-ver, /usr/local/sbin/maldet --checkout *`;

const ENV_CMD = `HOST=127.0.0.1
PORT=3000
MALDET_ALLOWED_ROOTS="/var/www,/home,/tmp"
MALDET_BASE_DIR="/usr/local/maldetect"
NODE_ENV=production`;

const SYSTEMD_CMD = `[Unit]
Description=Maldet-Web-GUI
After=network.target

[Service]
Type=simple
User=maldetgui
WorkingDirectory=/opt/Maldet-Web-GUI
EnvironmentFile=/opt/Maldet-Web-GUI/.env
ExecStart=/usr/bin/node /opt/Maldet-Web-GUI/server.ts
Restart=on-failure

[Install]
WantedBy=multi-user.target`;

const TUNNEL_CMD = `# Access safely from your workstation without exposing port 3000 publicly
ssh -N -L 3000:127.0.0.1:3000 user@your-ubuntu-server
# Then open http://localhost:3000 in your browser`;

const STEPS = [
  {
    title: '01. Install Linux Malware Detect and optional ClamAV',
    description:
      'Clone the official rfxn/linux-malware-detect repository on your Ubuntu server, run the installer, and pull the latest malware signatures.',
    code: INSTALL_CMD,
    copyLabel: 'Copy Install Script',
  },
  {
    title: '02. Configure environment variables',
    description:
      'Bind the server to localhost (127.0.0.1) for SSH tunnel or reverse proxy access and restrict allowed scan directories.',
    code: ENV_CMD,
    copyLabel: 'Copy .env Template',
  },
  {
    title: '03. Scope non-root privileges (optional)',
    description:
      'Avoid running the Express service as root in production. Enable Maldet public scanning and initialize the dedicated service account’s scan directories.',
    code: SUDOERS_CMD,
    copyLabel: 'Copy Sudoers Rule',
  },
  {
    title: '04. Run as a systemd service',
    description:
      'Keep the console running across reboots after building the frontend with npm run build.',
    code: SYSTEMD_CMD,
    copyLabel: 'Copy Unit File',
  },
  {
    title: '05. Connect over an SSH tunnel',
    description:
      'For headless servers without a public HTTPS reverse proxy, forward port 3000 over SSH so traffic stays encrypted.',
    code: TUNNEL_CMD,
    copyLabel: 'Copy SSH Command',
  },
];

export function SetupView({ environment }: SetupViewProps) {
  const checks = [
    {
      label: 'maldet executable',
      ok: Boolean(environment?.maldetAvailable),
      detail: environment?.maldetPath ?? 'Not found on this host',
    },
    {
      label: 'Session reports directory',
      ok: Boolean(environment?.sessReadable),
      detail: environment?.sessDir ?? `${environment?.baseDir ?? '/usr/local/maldetect'}/sess`,
    },
    {
      label: 'Quarantine directory',
      ok: Boolean(environment?.quarantineReadable),
      detail: environment?.quarantineDir ?? `${environment?.baseDir ?? '/usr/local/maldetect'}/quarantine`,
    },
    {
      label: 'Event log readable',
      ok: Boolean(environment?.logReadable),
      detail: environment?.eventLogPath ?? `${environment?.baseDir ?? '/usr/local/maldetect'}/event_log`,
    },
    {
      label: 'conf.maldet access',
      ok: Boolean(environment?.confReadable),
      detail: environment?.confWritable
        ? 'Read & write'
        : environment?.confReadable
          ? 'Read-only'
          : `${environment?.baseDir ?? '/usr/local/maldetect'}/conf.maldet`,
    },
    {
      label: 'inotify-tools binary',
      ok: Boolean(environment?.inotifyAvailable),
      detail: environment?.inotifyAvailable ? 'Installed' : 'Required for real-time monitor',
    },
    {
      label: 'ClamAV binary',
      ok: Boolean(environment?.clamscanAvailable),
      detail: environment?.clamscanAvailable ? 'Installed' : 'Optional',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Live host checklist */}
      <section className="rounded-lg border border-[#1F2A3D] bg-[#111827] overflow-hidden">
        <div className="border-b border-[#1F2A3D] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#E5E9F0]">Current Host Checks</h2>
        </div>
        <div className="divide-y divide-[#1F2A3D]">
          {checks.map((item) => (
            <div
              key={item.label}
              className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between text-xs"
            >
              <span className="font-medium text-[#E5E9F0]">{item.label}</span>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[#8B98AD]">{item.detail}</span>
                <span
                  className={`font-semibold whitespace-nowrap ${
                    item.ok ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                  }`}
                >
                  {item.ok ? 'Ready' : 'Action needed'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Deployment steps */}
      <section className="space-y-5">
        {STEPS.map((step) => (
          <article
            key={step.title}
            className="rounded-lg border border-[#1F2A3D] bg-[#111827] p-5 space-y-3"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#E5E9F0]">{step.title}</h3>
                <p className="max-w-2xl text-xs leading-relaxed text-[#8B98AD]">
                  {step.description}
                </p>
              </div>
              <CopyButton text={step.code} label={step.copyLabel} />
            </div>
            <pre className="overflow-x-auto rounded-md border border-[#1F2A3D] bg-[#0B0F17] p-4 font-mono text-xs leading-relaxed text-[#CBD5E1]">
              {step.code}
            </pre>
          </article>
        ))}
      </section>

      {/* Effort breakdown table matching user's original question */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#E5E9F0]">
          Effort Estimate &amp; Optional Extensions
        </h2>
        <div className="overflow-x-auto rounded-lg border border-[#1F2A3D] bg-[#111827]">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#1F2A3D] text-xs font-medium text-[#8B98AD]">
                <th className="px-4 py-3">Scope Tier</th>
                <th className="px-4 py-3 whitespace-nowrap">Typical Effort</th>
                <th className="px-4 py-3">Included Capabilities</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2A3D] text-xs">
              <tr>
                <td className="px-4 py-3 font-medium text-[#E5E9F0] whitespace-nowrap">
                  Full Admin Console (Included)
                </td>
                <td className="px-4 py-3 font-mono tabular-nums text-[#38BDF8] whitespace-nowrap">
                  1–2 weeks
                </td>
                <td className="px-4 py-3 text-[#CBD5E1]">
                  Scans (-a / -r), live output, reports, quarantine/clean/restore/delete/purge,
                  inotify monitor controls, signature/version updates (-u / -d), sample submission
                  (--checkout), cron inspection and custom scheduling, conf.maldet and ignore-list
                  editors, and event_log viewer.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-[#E5E9F0] whitespace-nowrap">
                  Production Packaging
                </td>
                <td className="px-4 py-3 font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                  +1–2 weeks
                </td>
                <td className="px-4 py-3 text-[#CBD5E1]">
                  Adds .deb packaging, automated sudoers setup, multi-user RBAC, cron scan
                  scheduling, webhook/email alerting, and end-to-end test coverage.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
