# Maldet Console — Web GUI for Linux Malware Detect

A dark, precision web console with a real Express backend that lets system administrators launch on-demand and recent file scans using `rfxn/linux-malware-detect` (`maldet`), track live scan output, inspect parsed scan reports, and verify host readiness from a browser on a headless Ubuntu server.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> Your confirmed choices from the initial questions lock in the core scope below. Two minor defaults are proposed for confirmation before building begins.

- **Confirmed — Architecture**: Local web GUI powered by a real Node.js / Express backend invoking the host `maldet` CLI and reading `/usr/local/maldetect/` artifacts directly.
- **Confirmed — Primary Workflows**: Focused on **on-demand scans** (`--scan-all`) and **recent file scans** (`--scan-recent`), paired with the directly supporting scan-output, session report viewer, and effort/setup guidance needed to run them safely.
- **Confirmed — Deployment Target**: Headless Ubuntu web server accessed via browser (e.g. over SSH tunnel or reverse proxy).
- **Confirmed — Visual Aesthetic**: Dark precision security console with cool neutral slate surfaces, crisp hairlines, monospace tabular data, and disciplined semantic accents.
- **Open Choice — Allowed Scan Roots (Default: `/var/www,/home,/tmp`)**: To keep web-initiated scans contained on a headless server, the backend restricts scan targets to directories configured via `MALDET_ALLOWED_ROOTS` (falling back to `/var/www,/home,/tmp`). Let me know if you prefer different default directories (such as `/srv` or `/opt`).
- **Open Choice — Optional Future Modules**: Quarantine/restore actions, real-time `inotify` monitor toggles, and visual `conf.maldet` editing are excluded from this initial build to match your selected scope, though they are costed in the effort breakdown below as follow-up phases.

---

### 1. Overview & Core Concept

- **What It Does**: **Maldet Console** replaces repetitive SSH sessions and complex `maldet` command flags with a focused browser interface for launching full-directory (`-a`) and time-windowed recent (`-r`) malware scans, viewing live `event_log` progress while a scan runs, inspecting structured scan reports from `/usr/local/maldetect/sess/`, and copying exact generated `maldet` CLI commands.
- **Target Audience**: Linux/Ubuntu server administrators and web hosting operators managing headless servers who want fast, safe, repeatable malware scans without memorizing flags or digging through raw plaintext session reports.
- **Key Value**: Cuts scan setup friction, surfaces structured file-hit results and history cleanly, and enforces safe path and access checks before running privileged CLI commands on the server.

#### Effort Breakdown — Building a GUI for `linux-malware-detect` on Ubuntu

| Scope Tier | Estimated Effort | What It Covers |
| :--- | :--- | :--- |
| **MVP (This Build)** | **1–2 days** | Express backend wrapper, host detection, admin auth gate, on-demand (`-a`) & recent (`-r`) scan launcher, live scan status/log tail, parsed session report history, Ubuntu setup guide. |
| **Full Admin Suite** | **1–2 weeks** | Adds quarantine/clean/restore controls (`--quarantine`, `--clean`, `--restore`), real-time `inotify` monitor controls (`--monitor`), signature updates (`-u` / `-d`), and a validated `conf.maldet` + ignore-list editor. |
| **Production Hardening & Packaging** | **+1–2 weeks** | Adds `.deb` or `systemd` packaging, scoped `sudoers` automation, multi-user RBAC, scheduled scan cron management, email/webhook alerting, and automated tests. |

---

### 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Sign-In / First-Run Setup**: On first visit, the administrator either signs in using the server-configured passcode (`MALDET_ADMIN_PASSCODE`) or completes an inline one-time admin setup if no passcode environment variable is set yet.
  2. **Host Readiness Check**: Immediately after authentication, the dashboard queries the Express backend to detect whether `maldet`, ClamAV (`clamscan`), and `/usr/local/maldetect` are installed and readable on the Ubuntu host. If missing (for example, in a cloud preview before deploying to Ubuntu), the workspace cleanly displays an actionable setup guide with copyable install commands and keeps the deterministic CLI command preview builder interactive—without fabricating fake scan results.
  3. **Run On-Demand or Recent Scan**: The operator selects **Scan All (`-a`)** or **Scan Recent (`-r`)**, enters or picks a validated server directory path (e.g., `/var/www/html`), sets the lookback window in days for recent scans, optionally enables background execution (`-b`) and per-run overrides (`-co scan_clamscan=1`, `-co scan_yara=1`, `-co quarantine_hits=0`), inspects the live-updated `maldet` command preview, and launches the scan.
  4. **Monitor Active Scan & Log Output**: While a scan executes, the interface polls real process state and streams filtered `{scan}` entries from `/usr/local/maldetect/event_log` alongside stdout/stderr output and a clear stop control.
  5. **Inspect Scan History & Reports**: Completed scans parsed from `/usr/local/maldetect/sess/session.*` appear in a compact, searchable tabular history showing Scan ID, started/completed timestamps, total files scanned, total hits, and cleaned count. Selecting a row opens a detailed report drawer with the full file-hit list (`{HEX}`, `{YARA}`, `{MD5}`, `{CLAMAV}` signature tag, infected path, quarantine target) and a raw report copy action.
  6. **Ubuntu Deployment & Sudoers Reference**: A concise setup view provides exact copyable commands for cloning/installing `rfxn/linux-malware-detect`, configuring a non-root `sudoers` rule scoped strictly to `/usr/local/sbin/maldet`, and running the Express server behind Nginx/HTTPS or an SSH tunnel.

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Utilitarian, dark precision security console inspired by modern Linux infrastructure tooling—high-signal, calm, and completely free of glowing neon, fake radar graphics, or decorative clutter.
  - *Color Palette & Mood* (60-30-10 discipline, strictly cool dark neutrals):
    - Canvas (60%): Deep slate `#0B0F17` (`--background`).
    - Structural Surfaces (30%): Elevated panel `#111827` (`--surface`), hover/table header `#172033` (`--surface-muted`), crisp 1px hairlines `#1F2A3D` (`--border`), primary text `#E5E9F0` (`--foreground`), muted text `#8B98AD` (`--muted-foreground`).
    - Accent & Semantics (10%): Steel cyan-blue `#38BDF8` (`--primary`) reserved strictly for primary action buttons, active navigation state, and keyboard focus rings. Semantic state colors paired always with explicit text labels (never color alone): emerald `#22C55E` (clean / available), amber `#F59E0B` (recent window / warning / not installed), crimson `#EF4444` (malware hit / error).
  - *Typography & Hierarchy*:
    - Display & Navigation: `Plus Jakarta Sans` (SemiBold 600, subtle dark-mode optical tracking).
    - Body & Controls: `DM Sans` (Regular 400 / Medium 500, crisp 13px–15px readability).
    - Paths, Scan IDs, CLI Previews, Metrics & Logs: `JetBrains Mono` with `font-variant-numeric: tabular-nums` so counts, timestamps, and rows align vertically without jitter.
  - *Component Styling & Layout*:
    - Desktop-first workspace (`240px` left sidebar navigation + single-row breadcrumb top bar with at most 1 primary action + spacious main viewport).
    - Single-elevation flat panels separated by 1px hairline borders and generous whitespace (no nested bordered card sandwiches, no thick left accent stripes).
    - Zero-pill static metadata: timestamps, signature counts, and status labels use clean unboxed text with `·` or `/` separators. Segmented buttons are reserved strictly for interactive controls (`Scan All` vs `Scan Recent`, filter tabs).
    - Compact high-density data rows (`40px` height) for scan history and file hits.
    - No decorative pulsing dots next to titles or headings; a live indicator appears solely while a real `maldet` child process is running.

- **Interactive Feedback & Motion**:
  - Transitions settle in under `180ms` using compositor-only `opacity`/`transform` changes (`prefers-reduced-motion` respected).
  - Every data-loading region provides complete **loading skeleton**, **empty state**, **host-missing setup state**, **error recovery**, and **copy-confirmation** feedback.

---

### 3. Key Product Decisions & Trade-Offs

- **Real Host Detection Over Mock Data**
  - *Chosen Approach*: Probe the actual host environment for `maldet`, `clamscan`, and `/usr/local/maldetect`. When absent, show an honest setup state alongside the working deterministic command builder rather than inventing fake scan results.
  - *Why*: Security tools must never display fabricated "0 threats found" or simulated hits—that misleads operators and hides real installation issues.
  - *Alternatives Considered*: Pre-seeding fake historical scans and simulated progress bars (rejected because real operational clarity is essential for server security tools).

- **Express Backend With Direct CLI Wrapping (No Extra Database)**
  - *Chosen Approach*: Store no duplicate scan database; read historical reports directly from `/usr/local/maldetect/sess/` and runtime events from `/usr/local/maldetect/event_log`. Keep active job tracking and session tokens in server memory (with optional minimal in-memory hashed admin bootstrap credential if `MALDET_ADMIN_PASSCODE` is unset).
  - *Why*: `/usr/local/maldetect/` is already the single source of truth on Ubuntu—avoiding an external database keeps installation lightweight and guarantees the GUI never drifts out of sync with CLI scans run over SSH.
  - *Alternatives Considered*: Adding SQLite/PostgreSQL to mirror scan records (deferred to a future multi-server phase).

- **Scoped Scan-Only Surface Area**
  - *Chosen Approach*: Focus the console tightly on **Scan Launcher**, **Active Scan & Log**, **Scan Reports**, and **Ubuntu Setup**, using runtime `-co` flags for ClamAV/YARA/alert-only toggles instead of writing back to `conf.maldet`.
  - *Why*: Directly matches your chosen workflow scope and dramatically lowers the risk of unintended filesystem mutations (like auto-suspending users or misconfiguring global daemon settings) in v1.
  - *Alternatives Considered*: Building full quarantine, monitor, and global config editors right away (deferred to Phase 2).

---

### 4. Technical Architecture & Data Strategy

#### System & Component Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    Browser Client (React + TypeScript)                  │
│  ┌───────────────┐  ┌────────────────────────────────────────────────┐  │
│  │ Auth Gate     │  │ Workspace Shell (240px Sidebar + Top Bar)      │  │
│  │ - Sign In     │  │  ┌──────────────┐  ┌────────────────────────┐  │  │
│  │ - First-Run   │  │  │ Run Scan     │  │ Active Scan & Log      │  │  │
│  │   Setup Form  │  │  │ (-a / -r,    │  │ (Process state, stop,  │  │  │
│  └───────┬───────┘  │  │  flags, CLI  │  │  filtered event_log)   │  │  │
│          │          │  │  preview)    │  └────────────────────────┘  │  │
│          │          │  └──────────────┘  ┌────────────────────────┐  │  │
│          │          │  ┌──────────────┐  │ Ubuntu Setup & Guide   │  │  │
│          │          │  │ Scan Reports │  │ (Install, sudoers,     │  │  │
│          │          │  │ & Hit Drawer │  │  reverse-proxy notes)  │  │  │
│          │          │  └──────────────┘  └────────────────────────┘  │  │
│          │          └───────────────────────┬────────────────────────┘  │
└──────────┼──────────────────────────────────┼───────────────────────────┘
           │ Authorization: Bearer <token>    │ JSON REST (/api/*)
           ▼                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                   Express Server (server.ts, Port 3000)                 │
│  ┌──────────────────┐  ┌────────────────────┐  ┌─────────────────────┐  │
│  │ Auth Middleware  │  │ Input Validator &  │  │ Job Manager         │  │
│  │ (scrypt verify,  │  │ Path Confinement   │  │ (single/tracked     │  │
│  │  Bearer session) │  │ (allowed roots,    │  │  spawn w/ shell:    │  │
│  └──────────────────┘  │  SCANID regex)     │  │  false, kill hook)  │  │
│                        └─────────┬──────────┘  └──────────┬──────────┘  │
└──────────────────────────────────┼────────────────────────┼─────────────┘
                                   │                        │
                  Read-only files  ▼                        ▼  execFile / spawn
┌─────────────────────────────────────────────────────────────────────────┐
│                   Ubuntu Host Filesystem & LMD Binary                   │
│   /usr/local/sbin/maldet (or PATH)  ·  /usr/local/maldetect/sess/*      │
│   /usr/local/maldetect/event_log    ·  /usr/local/maldetect/conf.maldet │
└─────────────────────────────────────────────────────────────────────────┘
```

#### Data Model & State Entities

- **AuthSession**: `{ token, createdAt, mode: 'env' | 'claimed' }` — held strictly in React memory (not browser local storage) and validated server-side on every protected `/api/*` request.
- **HostEnvironment**: `{ maldetAvailable, maldetPath, maldetVersion, clamscanAvailable, yaraAvailable, logReadable, sessReadable, allowedRoots, mode }`.
- **ScanRequest**: `{ mode: 'all' | 'recent', targetPath, recentDays, background, useClamscan, useYara, alertOnly }` — validated against `allowedRoots` and numeric bounds before building the argument array and CLI preview string.
- **ActiveScanJob**: `{ id, commandPreview, startedAt, status: 'running' | 'completed' | 'stopped' | 'failed', exitCode, stdoutTail, stderrTail, detectedScanId }`.
- **ScanReportSummary & Detail**: `{ scanId, host, startedAt, completedAt, totalFiles, totalHits, totalCleaned, hits: [{ engine, signature, filePath, quarantinePath }], rawReport }`.
- **EventLogEntry**: `{ timestamp, tag, message, raw }`.

#### Interactive Component & State Mapping

- **Auth Gate** → Calls `/api/auth/status`, `/api/auth/setup` (only available when unconfigured), and `/api/auth/login`; stores the returned bearer token in memory and handles sign-out (`POST /api/auth/logout`).
- **Sidebar & Top Bar** → Switches between **Overview / Run Scan**, **Reports**, **Event Log**, and **Ubuntu Setup**, showing real host detection state and a single primary **New Scan** trigger.
- **Run Scan View** → Form controls validate paths and day ranges inline, dynamically render the exact copyable `maldet` command preview, dispatch `POST /api/scans`, and transition immediately into active scan monitoring when `maldet` is installed (or display clear install guidance with copyable CLI command if absent).
- **Active Scan & Event Log View** → Polls `GET /api/scans/active` and `GET /api/logs?tag=scan&limit=200` while a scan runs, allows terminating a running foreground scan via `POST /api/scans/:id/stop`, and supports filtering log lines by tag or search text.
- **Scan Reports View & Detail Drawer** → Loads `GET /api/reports`, supports client-side search and hit-only filtering, and fetches `GET /api/reports/:scanId` on row selection with one-click copy of the raw report text.
- **Ubuntu Setup View** → Offers copy-to-clipboard snippets for installing `rfxn/linux-malware-detect`, optional ClamAV integration, non-root `sudoers` configuration, and binding the server safely behind an SSH tunnel or reverse proxy.

#### Security Safeguards Built Into the Backend

- **No shell interpolation**: All `maldet` calls pass validated argument arrays directly to `execFile` / `spawn` with `shell: false`, preventing command injection from user-supplied paths, flags, or scan IDs.
- **Strict path and identifier confinement**: Target directories are normalized and verified to stay inside configured `MALDET_ALLOWED_ROOTS` (using boundary checks with trailing path separators), and report IDs must match LMD's timestamp-plus-PID pattern before opening files in `/usr/local/maldetect/sess/`.
- **Server-enforced access control**: Every scan, report, and log route requires a server-verified bearer token backed by `MALDET_ADMIN_PASSCODE` (in `.env.example` / Secrets) or a one-time `scrypt`-hashed first-run admin password setup, with safe escaped React text rendering for all log and report content.
