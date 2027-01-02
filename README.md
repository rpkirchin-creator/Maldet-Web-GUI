# Maldet-Web-GUI
## Credits

- **Maldet-Web-GUI**: **rpkirchin** (`rpkirchin@gmail.com`) — https://github.com/rpkirchin-creator/Maldet-Web-GUI.git
- **Linux Malware Detect (LMD / `maldet`)**: Ryan MacDonald / **R-fx Networks** emailto:proj@rfxn.com
— licensed under the GNU General Public License v2 (GPLv2).
https://github.com/rfxn/linux-malware-detect.git
A local web GUI with a real Express backend for managing **Linux Malware Detect (`maldet`)** on headless Ubuntu/Debian servers.

On startup, Maldet-Web-GUI opens a welcome popup displaying the official `maldet` GitHub repository link, live checks for installed LMD setup files on your host, quick-install commands if `maldet` is missing, and a **Start App** button — with no login screen required.

---

## Features

- **Run Scan** — Launch on-demand (`-a`) and recent-file (`-r`) scans with live CLI preview and runtime `-co` overrides.
- **Active Scan** — Stream live `stdout`/`stderr` output, elapsed timer, PID, stop button, background/cron `maldet` process detection (`pgrep`), and session job history.
- **Scan Reports** — Browse and search legacy and TSV session reports, inspect details, and run `--quarantine`, `--clean`, or `--restore`.
- **Quarantine** — View isolated files and companion `.info` metadata, restore false positives, permanently delete single items, or run typed-confirmation `PURGE` (`--purge`).
- **Monitor & Updates** — Start/reload/stop real-time `inotify` monitoring (`users` or custom paths), update signatures (`--update-sigs`) or LMD version (`--update-ver`), and submit samples via `--checkout` (with typed confirmation).
- **Schedule & Cron** — Inspect `/etc/cron.daily/maldet`, `/etc/cron.d/maldet-sigup`, and `/etc/cron.d/maldet-custom`, plus create, edit, or remove a custom scheduled scan.
- **Config & Ignores** — Edit allowlisted `conf.maldet` settings (preserving comments and unrelated lines) and manage `ignore_paths`, `ignore_sigs`, and `ignore_inotify`.
- **Event Log** — Filter and search the active account's Maldet event log by tag, keyword, and line limit.
- **Ubuntu Setup** — Live readiness checklist and copyable installation, `.env`, `sudoers`, `systemd`, and SSH tunnel snippets.
- **Live Activity Indicators** — Top-bar spinner and elapsed clock, sidebar `Running` / `bg` / `Watching` states, button spinners, and dismissible completion/error toasts.

---

<img src="Images/Screenshot from 2026-12-27 09-16-48.png" width="50%" alt="Description of image">

<img src="Images/Screenshot from 2026-12-27 09-17-22.png" width="50%" alt="Description of image">

<img src="Images/Screenshot from 2026-12-27 09-41-24.png" width="50%" alt="Description of image">

<img src="Images/Screenshot from 2026-12-27 09-41-41.png" width="50%" alt="Description of image">

<img src="path/to/your/image.png" width="50%" alt="Description of image">

<img src="Images/Screenshot from 2026-12-27 09-41-56.png" width="50%" alt="Description of image">


......

## Requirements & Dependencies

### Operating System & System Packages

- **Linux / Ubuntu or Debian** (Ubuntu 22.04 LTS / 24.04 LTS recommended)
- **Node.js 22+** (required for running `node server.ts` directly in production) and **npm**
- **`git`** — to clone Linux Malware Detect
- **`inotify-tools`** — required for real-time file monitoring (`--monitor`)
- **Linux Malware Detect (`maldet`)** — [rfxn/linux-malware-detect](https://github.com/rfxn/linux-malware-detect.git)
- **Optional scanners** (recommended for better detection speed and coverage):
  - `clamav` and `clamav-daemon` (`clamscan` / `clamd`)
  - `yara`

### Application Dependencies (`package.json`)

- **Runtime**: `express`, `dotenv`, `react`, `react-dom`, `lucide-react`, `@google/genai`
- **Build & Tooling**: `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `tsx`, `esbuild`, `autoprefixer`

> **Note:** On hosts where `maldet` is not installed, Maldet-Web-GUI still launches honestly — showing missing status in the Welcome popup and Ubuntu Setup checklist, and returning `503 MALDET_NOT_INSTALLED` with copyable CLI commands instead of simulated data.

---

## Installation

### 1. Install System Packages & Linux Malware Detect

```bash
sudo apt update && sudo apt install -y git inotify-tools clamav clamav-daemon yara
git clone https://github.com/rfxn/linux-malware-detect.git
cd linux-malware-detect
sudo ./install.sh
sudo maldet --update-ver
sudo maldet --update-sigs
```

### 2. Clone & Install App Dependencies

```bash
git clone https://github.com/rpkirchin-creator/Maldet-Web-GUI.git
cd Maldet-Web-GUI
npm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env` and adjust values for your server:

```bash
cp .env.example .env
```

| Variable | Default | Description |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` (recommended) | Network interface to bind. Use `127.0.0.1` with an SSH tunnel or authenticated reverse proxy. |
| `PORT` | `3000` | HTTP port for the Express server. |
| `MALDET_ALLOWED_ROOTS` | `/var/www,/home,/tmp` | Comma-separated absolute paths permitted for scans, monitor paths, and sample checks. |
| `MALDET_BASE_DIR` | `/usr/local/maldetect` | Base directory containing `conf.maldet`, `sess/`, `quarantine/`, `sigs/`, and `event_log`. |
| `MALDET_BIN` | auto-detected | Optional explicit path to the `maldet` executable (defaults to `PATH` / `/usr/local/sbin/maldet`). |
| `APP_URL` | optional | Public URL when deployed behind a reverse proxy. |

### Non-root public scanning setup

After installing Maldet from its official source, review the setup script in a
trusted checkout before running it as root. On Linux, with Node.js 22+ and the
`acl` package installed, replace `maldetgui` with the non-root account that
runs the GUI:

```bash
sudo node scripts/configure-maldet.mjs --user maldetgui
```

The script enables the system-wide `scan_user_access` setting, creates that
account's public-scan directories if missing, grants it read access to Maldet
signatures, and applies the local initialization fixes. It does not expose
root scan data or install a background service. Modified files are backed up
in a root-only directory under the Maldet installation. The public audit log
is user-owned and is not a trusted system audit trail.

The script only supports the tested Maldet 2.0.1 source layout. It refuses
unrecognized versions or code, symlinked installation paths, and installation
paths or files that are not root-owned and protected from group/other writes.
It will not automatically change installation ownership. For a non-default
installation, supply `--base-dir /absolute/path`.

The GUI uses the account's `pub/<user>/sess`, `pub/<user>/quar`, and
`pub/<user>/event_log`; it does not display root scan data. Root processes
continue to use the standard root-owned paths.

### Maldet updates

Automatic Maldet program and signature updates are **not changed**. A program
update or reinstall can overwrite the local patch, and signature replacements
can affect permissions. There is no automatic monitor: check the installation
after updates and regularly if automatic program updates are enabled:

```bash
sudo node scripts/configure-maldet.mjs --user maldetgui --check
```

If the check reports that the patch or access needs restoring, rerun the setup
command above. If it reports an unsupported version or changed source, do not
force the patch: review and update the script for that version first. The
check does not guarantee that later updates will remain compatible.

---

## Running & How to Use

### Development Mode

```bash
npm run dev
```

Starts Express with Vite middleware (`tsx server.ts`) on port `3000`.

### Production Build & Start

```bash
npm run build
npm start
```

Runs `vite build` followed by `node server.ts`.

### Using the Console

1. Open `http://localhost:3000` in your browser.
2. Review the **Welcome Popup**:
   - Confirm the official `maldet` GitHub link.
   - Check which setup files and optional engines (`maldet`, `conf.maldet`, `sess/`, `quarantine/`, `event_log`, `inotifywait`, `clamscan`, `yara`) were detected on your host.
   - Use **Recheck** after installing packages, or copy the quick-install command block if `maldet` is missing.
   - Click **Start App** to enter the console.
3. Click **Host Setup & Repo** at the bottom of the left sidebar anytime to reopen the Welcome popup.
4. Use the sidebar sections to launch scans, monitor live output, inspect reports, manage quarantined files, control `inotify` monitoring, update signatures, manage cron schedules, edit `conf.maldet` / ignore lists, and search `event_log`.

GUI-started scans remain managed while navigating the interface, and their
**Stop Scan** button targets only that scan and its subprocesses. They may not
survive a GUI server restart. Existing detached and cron scans are displayed
separately and cannot be stopped through this button. On Linux, Stop sends
SIGTERM to the scan's isolated process group and escalates to SIGKILL after
five seconds if needed. Separately running services such as the ClamAV daemon
are not signaled and may continue work already handed to them.

---

## Headless Ubuntu Production Setup

### Security Notice (No Built-In Login)

Because this app intentionally omits a built-in login screen, **do not expose port `3000` directly to the public internet**. Either:
- Bind to `HOST=127.0.0.1` and connect over an **SSH tunnel**, or
- Place it behind an authenticated **HTTPS reverse proxy** (e.g., Nginx/Caddy with Basic Auth, SSO, or VPN access).

### SSH Tunnel

```bash
ssh -N -L 3000:127.0.0.1:3000 user@your-ubuntu-server
# Open http://localhost:3000 locally
```

### Non-Root `sudoers` (Optional)

Create a dedicated user (`maldetgui`) and grant tightly scoped `sudo` access via `sudo visudo -f /etc/sudoers.d/maldet-web-gui`:

```sudoers
maldetgui ALL=(root) NOPASSWD: /usr/local/sbin/maldet -a *, /usr/local/sbin/maldet -r *, /usr/local/sbin/maldet -b *, /usr/local/sbin/maldet --quarantine *, /usr/local/sbin/maldet --clean *, /usr/local/sbin/maldet --restore *, /usr/local/sbin/maldet --purge, /usr/local/sbin/maldet --monitor *, /usr/local/sbin/maldet --kill-monitor, /usr/local/sbin/maldet --update-sigs, /usr/local/sbin/maldet --update-ver, /usr/local/sbin/maldet --checkout *
```

### `systemd` Unit

Save as `/etc/systemd/system/maldet-web-gui.service`:

```ini
[Unit]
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
WantedBy=multi-user.target
```

Enable and start:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now maldet-web-gui
```

---

## Built-In Safety Safeguards

- All backend commands run via `execFile`/`spawn` with explicit argument arrays (`shell: false`).
- Scan targets, monitor paths, and sample paths are restricted to `MALDET_ALLOWED_ROOTS` (or the quarantine directory where applicable).
- Scan IDs, config keys, cron expressions, and quarantine filenames are strictly validated; symlink targets are rejected during quarantine deletion.
- Destructive or external actions require typed confirmation (`PURGE` to purge quarantine/caches, `SUBMIT` to send a sample via `--checkout`).

---

## Linux Malware Detect Reference

- Official Repository: **https://github.com/rfxn/linux-malware-detect.git**
- GitHub Page: **https://github.com/rfxn/linux-malware-detect**

---

## Credits

- **Maldet-Web-GUI**: **rpkirchin** (`rpkirchin@gmail.com`) — https://github.com/rpkirchin-creator/Maldet-Web-GUI.git
- **Linux Malware Detect (LMD / `maldet`)**: Ryan MacDonald / **R-fx Networks**email:proj@rfxn.com
 — licensed under the GNU General Public License v2 (GPLv2).
https://github.com/rfxn/linux-malware-detect.git
