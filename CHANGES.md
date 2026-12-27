# Maldet Web GUI and local Maldet changes

This records the changes made on December 27, 2026. Paths under
`/usr/local/maldetect` refer to the installed Linux Malware Detect (Maldet)
on this host; they are outside this repository.

## Web GUI

- [package.json](./package.json): updated `esbuild` from `^0.25.0` to
  `^0.28.0` to resolve its Vite 8 peer-dependency conflict.
- [package-lock.json](./package-lock.json): generated when dependencies were
  installed.
- [vite.config.ts](./vite.config.ts): replaced `__dirname` with
  `import.meta.dirname` for compatibility with Vite's native config loader.
- [server.ts](./server.ts): non-root server processes use their own
  `pub/<user>/sess`, `pub/<user>/quar`, and `pub/<user>/event_log` paths.
  Root processes retain the standard root-owned paths. Report listing and
  detail parsing support both legacy reports and Maldet 2.x `session.tsv.*`
  reports, preferring TSV when both exist for the same scan.
- [src/shared/types.ts](./src/shared/types.ts): added the effective session,
  quarantine, and event-log paths to the host environment response.
- [src/components/ScanView.tsx](./src/components/ScanView.tsx),
  [src/components/SetupView.tsx](./src/components/SetupView.tsx), and
  [src/components/WelcomeModal.tsx](./src/components/WelcomeModal.tsx):
  display the effective paths. [src/App.tsx](./src/App.tsx) no longer labels
  the event log with a fixed root path.
- [README.md](./README.md): documented public-scan paths and report support.
- [tests/public-scan-data.test.ts](./tests/public-scan-data.test.ts): added
  an integration test for public directories, reports, quarantine, and logs.
- [server.ts](./server.ts), [src/server/processGroups.ts](./src/server/processGroups.ts),
  and [src/components/ActivityView.tsx](./src/components/ActivityView.tsx):
  show the GUI-managed scan PID and stop its isolated process group, waiting
  for it to exit and escalating to SIGKILL after five seconds if needed.
  GUI scans no longer use Maldet's detached `-b` mode and may not survive a
  server restart. Detached cron and external scans are not controlled.
- [tests/managed-scan-stop.test.mjs](./tests/managed-scan-stop.test.mjs):
  tests managed scan cancellation, stubborn workers, and unrelated processes.
- [scripts/configure-maldet.mjs](./scripts/configure-maldet.mjs): added an
  opt-in setup and check tool for the tested Maldet 2.0.1 installation layout.
  [tests/configure-maldet.test.mjs](./tests/configure-maldet.test.mjs) tests
  patch validation and, when run as root, an isolated setup fixture.

The existing JSON files were checked and parsed successfully; no JSON syntax
changes were necessary.

## Host scanner tools

Installed `inotify-tools` 3.22.6.0-4 and `yara` 4.5.0-1build2 from the
configured Ubuntu repositories, including their required libraries. Verified
that inotify detects file creation and that YARA can run a test rule. Maldet's
`scan_yara` and `scan_clamscan` settings were not changed.

## Installed Maldet configuration

### `/usr/local/maldetect/conf.maldet`

Enabled public scanning by changing:

```diff
-scan_user_access="0"
+scan_user_access="1"
```

This is a system-wide setting. Eligible non-root users may scan files they can
access; it does not grant them permission to read root-owned files.

### Public scan directories

Ran `sudo -A /usr/local/sbin/maldet --mkpubpaths`. Maldet initialized public
scan directories for eligible local accounts. For the `bernie` account, the
relevant paths are:

- `/usr/local/maldetect/pub/bernie/sess` - scan sessions and reports
- `/usr/local/maldetect/pub/bernie/quar` - quarantine
- `/usr/local/maldetect/pub/bernie/tmp` - temporary scan files
- `/usr/local/maldetect/pub/bernie/event_log` - event log
- `/usr/local/maldetect/pub/bernie/audit.log` - per-user audit log created by
  the local initialization change described below

The root-owned report, quarantine, and system-log directories were not opened
to the public.

### Signature access control

Granted `bernie` read/traverse ACL access to `/usr/local/maldetect/sigs` and
`/usr/local/maldetect/sigs/custom.yara.d`, including default ACL entries for
new children. Granted `bernie` read access to the existing root-owned
`custom.hex.dat`, `custom.md5.dat`, and `custom.yara` signature files.
Other accounts were not granted these signature ACL entries.

## Installed Maldet code change

### `/usr/local/maldetect/internals/lmd_init.sh`

In `prerun`, non-root public scans no longer attempt to change the permissions
of the root-owned signature and system-log directories. Root runs continue to
initialize those directories:

```diff
-for _dir in "$sigdir" "$logdir" "$tmpdir" "$sessdir" "$quardir"; do
+local -a _dirs=("$tmpdir" "$sessdir" "$quardir")
+if [ "${pub:-0}" != "1" ]; then
+    _dirs+=("$sigdir" "$logdir")
+fi
+for _dir in "${_dirs[@]}"; do
```

In `_lmd_elog_init`, non-root scans use their own audit log instead of falling
back to the inaccessible root audit log:

```diff
 else
-    unset ELOG_AUDIT_FILE
+    ELOG_LOG_DIR="$userbasedir/$user"
+    ELOG_AUDIT_FILE="$ELOG_LOG_DIR/audit.log"
 fi
```

The per-user audit log is writable by that user and is **not** a trusted,
tamper-resistant system audit trail. Root continues to use
`/var/log/maldet/audit.log`.

**Maintenance:** `lmd_init.sh` is a local modification to installed Maldet
code, not part of this repository. A Maldet update or reinstall may overwrite
it; review the installed version and permissions after updating. Signature
updates or file replacements may also affect ACLs.

The setup script does not disable automatic updates or monitor for changes.
Run its `--check` mode after updates and regularly while automatic program
updates are enabled; see the [README](./README.md#non-root-public-scanning-setup).
It refuses unknown versions and unsafe installation ownership rather than
forcing a patch. The local installation inspected here was owned by `bernie`,
so the script will refuse it until an administrator resolves that ownership
using an appropriately trusted installation procedure.

## Verification

- A non-root Maldet scan completed without the previous permission warnings;
  its report was readable and its per-user audit log contained valid records.
- The GUI API returned `bernie`'s public paths and existing scan reports.
- `node --import tsx --test tests/public-scan-data.test.ts` passed.
- `npm run lint`, `npm run build`, and
  `bash -n /usr/local/maldetect/internals/lmd_init.sh` passed.

Restart the web GUI after changing its application files.
