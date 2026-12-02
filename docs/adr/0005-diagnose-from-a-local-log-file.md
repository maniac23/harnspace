# Diagnose from a local log file alone

Status: accepted

Harnspace has no telemetry, no crash upload and no OS log. What it has is one JSONL file at `~/Library/Logs/Harnspace/main.log`, capped at 2 MB × 3 files, written by main through a closed event type, plus a Copy diagnostics button in `Settings → About` that puts versions, counts, failed writes and the last 500 lines on the clipboard. `crashReporter` is not started: with uploads off it still initialises Crashpad, stores minidumps under `userData/Crashpad` that nothing reads or prunes, and runs a crash-handler process — while macOS writes its own reports to `~/Library/Logs/DiagnosticReports` independently, and Electron's docs warn that a stripped release build's macOS frames are usually wrong. Unified logging was not adopted either, because a second format with no export and no control over retention is a second place to look. The full contract is [`docs/architecture/diagnostics.md`](../architecture/diagnostics.md).

## Considered options

- **`crashReporter` with local dumps only.** Collecting is not free: Crashpad is a separate process, minidumps accumulate unpruned in `userData`, and Electron exposes no API to read one, so the files exist for a person to carry somewhere by hand. Local-only collection is the worst half of crash reporting without the analysis that justifies it.
- **Unified logging (`os_log`) instead of a file.** It is the macOS-native channel and Console.app reads it, but retention and format belong to the OS, there is no supported way to export a window of it for an issue, and an offline app still needs a place it can put a 500-line tail on the clipboard.
- **A diagnostics screen.** A view, filters, a level picker. Rejected because it is a feature with its own states for a problem the user solves once, and because it invites a retention setting the scope has already excluded.
- **Per-session log files.** Better attribution on paper, but every line already carries a session id, and a bounded three-file set is easier to explain than a directory that grows a file per launch.

## Consequences

- A crash whose cause is not visible in the app's own lines is not diagnosable through this app: there is no symbolicated stack and no aggregate signal from other installs.
- Issue triage depends on the reporter copying text, so the snapshot is the product surface that this decision has to keep good.
- `connect-src 'none'` stays literally true — the sink is `fs`, and no module on the log path may import a network module.
- The secrecy guarantee rests on the closed event type plus a session scrub set over MCP values, so a leak requires both a new field and a missed scrub — which is why an event field is a change to the architecture document rather than a call site.
- Adding telemetry, a crash upload or an `os_log` mirror later is a visible reversal of a shipped promise, not an internal refactor.
