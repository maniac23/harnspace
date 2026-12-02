# Diagnostics

What Harnspace writes down about itself: the one log file, what a line may contain, how a secret stays out of it, what Copy diagnostics puts on the clipboard, and what a crash leaves behind. No telemetry, no crash upload, no OS log.

The code obligations live elsewhere: the renderer's duty to report CSP violations and crashes is [`renderer-host.md`](renderer-host.md)'s, the two `diagnostics` channels are [`ipc.md`](ipc.md)'s, quarantined paths and launch failures are [`data.md`](data.md)'s, journal states are [`write-path.md`](write-path.md)'s, and the masking that keeps a literal MCP value out of every model is [`mcp.md`](mcp.md)'s and [ADR-0004](../adr/0004-secrets-never-enter-the-view-model.md)'s. The decision to have no other diagnostic channel is [ADR-0005](../adr/0005-diagnose-from-a-local-log-file.md). Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md).

## Scope

Owned here: the sink and its location, the line format and envelope, the event catalogue and levels, rotation and retention, redaction, session markers and crash records, the Copy diagnostics snapshot, and the tests this design requires.

Owned elsewhere, and not restated:

| Concern                                                                                                    | Owner                                                                             |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `diagnostics:report` and `diagnostics:copySnapshot` transports, the diagnostic record union, rate limiting | [`ipc.md`](ipc.md)                                                                |
| CSP violations as an obligation, crash → `error.html`                                                      | [`renderer-host.md`](renderer-host.md)                                            |
| Quarantined database paths, migration failures, version skew                                               | [`data.md`](data.md)                                                              |
| Journal states, write recovery, backup retention                                                           | [`write-path.md`](write-path.md)                                                  |
| Masking MCP values where they are read                                                                     | [`mcp.md`](mcp.md), [ADR-0004](../adr/0004-secrets-never-enter-the-view-model.md) |
| The About screen's layout, the button's label and its copied feedback                                      | unowned — the layout of Settings screens was not part of #8                       |
| Offline as an acceptance criterion                                                                         | [`scope.md`](../product/scope.md)                                                 |

## Terms

- **Log** — the app's own record of what it did and what failed, in one file on this Mac. It is not the **Journal**, which is the durable record of a write in flight; a log line is disposable, and deleting the file costs nothing but history.
- **Session** — one main-process lifetime, identified by `ses_<time-sortable id>`, carried on every line that lifetime writes.
- **Scrub set** — the process-lifetime list of literal MCP values the writer replaces before a line reaches disk.
- **Snapshot** — the text Copy diagnostics puts on the clipboard.

## The file

```
~/Library/Logs/Harnspace/main.log
```

| Build       | Path                                                                                 |
| ----------- | ------------------------------------------------------------------------------------ |
| Packaged    | `app.getPath('logs')` → `~/Library/Logs/Harnspace/main.log`                          |
| Development | `app.setPath('logs', join(userData, 'logs'))` → the dev `userData`'s `logs/main.log` |

- **Both resolve once, early, before `ready`.** `getPath('logs')` is callable there, and the resolved string is cached by the app rather than re-derived per write.
- **Development must set the path explicitly.** The directory name comes from `CFBundleName`, which in an unpackaged run is `Electron`, so the default would be `~/Library/Logs/Electron` — one directory shared with every other Electron app the developer runs.
- **The directory is created by `getPath('logs')`; the file is created by the first append** with mode `0600` inside a `0700` directory. A log holds home paths and resource names, so the umask default of `0644` is not good enough.
- **Nothing in the app deletes it.** Resetting the index, quarantining a database and pruning a backup all leave it alone. Uninstalling leaves it too; it is the user's file.
- **There is no `os_log` mirror.** One sink, one place to look, and nothing that requires a second format.
- **A Finder-launched app has no stdout.** launchd redirects stdio to `/dev/null`, so `console.log` in main persists nowhere and the console mirror below is a development affordance, not a diagnostic channel.

## The line

One JSON object per line, UTF-8, LF, no BOM:

```json
{
  "v": 1,
  "t": "2026-11-17T09:30:11.482Z",
  "level": "info",
  "session": "ses_01JC7Q4M2A",
  "event": "scan-complete",
  "generation": 12,
  "durationMs": 840,
  "counts": { "skill": 31 },
  "problems": 2
}
```

| Key       | Meaning                                             |
| --------- | --------------------------------------------------- |
| `v`       | envelope version, `1`                               |
| `t`       | ISO-8601 UTC with milliseconds                      |
| `level`   | `info`, `warn` or `error`                           |
| `session` | the `ses_` id of the writing process                |
| `event`   | one name from the catalogue below                   |
| …fields   | that event's typed fields, in the catalogue's order |

| Cap          | Rule                                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------- |
| String field | 1 KB, then truncated with `truncated: true`                                                                 |
| Stack        | 20 frames, as one string with escaped newlines                                                              |
| Whole line   | 8 KB; a line that still exceeds it after the field caps is refused, and development logs one `console.warn` |

- **Every append is one `open('a')`, one write, one close.** A held file descriptor would follow a rotated inode, and there is no throughput reason to hold one at dozens of lines per session.
- **A failed write is swallowed.** It changes no operation's outcome and produces one `console.warn` per session in development and nothing in production — a log failure cannot be logged, and an app that fails a write because its log writes failed is worse than an app with no log.
- **A torn last line is dropped, never repaired.** Power loss and `kill -9` can leave a partial line; the two readers below parse what they get and ignore the rest.
- **A line that does not parse is not rewritten.** The file is append-only; there is no compaction pass and no repair path.

## Events

Closed. An unlisted event does not type-check, and adding one is a deliberate change to this table.

| Event                     | Level | Fields                                                                              |
| ------------------------- | ----- | ----------------------------------------------------------------------------------- |
| `session-start`           | info  | app version, Electron, Chromium, Node, macOS, arch, locale, packaged                |
| `session-end`             | info  | reason (`quit` \| `restart`)                                                        |
| `unclean-shutdown`        | warn  | previous session id                                                                 |
| `second-instance`         | info  | — (written by the primary)                                                          |
| `migration`               | info  | applied count, schema version                                                       |
| `db-version-skew`         | error | app schema, file `user_version`                                                     |
| `db-quarantine`           | error | path                                                                                |
| `app-meta-unreadable`     | warn  | key, code                                                                           |
| `scan-start`              | info  | generation, agent ids                                                               |
| `scan-complete`           | info  | generation, duration, counts per kind, counts per status, problem count             |
| `scan-cancel`             | info  | generation                                                                          |
| `scan-failed`             | error | generation, closed code (`scan-failed`, `import-failed`)                            |
| `scan-source-error`       | error | generation, agent, source, code                                                     |
| `scan-problem`            | info  | code, agent, source, path                                                           |
| `scan-problems-truncated` | warn  | omitted count                                                                       |
| `import-stale-generation` | warn  | generation, stored                                                                  |
| `write-previewed`         | info  | plan id, operation, agent, source, resource name, file count, bytes, conflict codes |
| `write-step`              | info  | journal id, step                                                                    |
| `write-committed`         | info  | journal id, duration                                                                |
| `write-failed`            | error | journal id, step, code, backup id                                                   |
| `write-unresolved`        | error | journal id, backup id                                                               |
| `journal-recovery`        | info  | journal id, from, to                                                                |
| `plan-stale`              | warn  | plan id, reason                                                                     |
| `backup-pruned`           | info  | backup id                                                                           |
| `untrusted-sender`        | warn  | channel, origin, sender id                                                          |
| `invalid-request`         | warn  | channel, issue paths                                                                |
| `handler-error`           | error | channel, code, message, stack                                                       |
| `state-invalid`           | error | issue paths                                                                         |
| `contract-violation`      | error | channel, issue paths                                                                |
| `csp-violation`           | error | directive, blocked URI, source, line, column, disposition                           |
| `renderer-error`          | error | name, message, stack                                                                |
| `unhandled-rejection`     | error | message                                                                             |
| `diagnostic-suppressed`   | warn  | kind, count                                                                         |
| `renderer-gone`           | error | reason, exit code                                                                   |
| `did-fail-load`           | error | error code, description, is main frame                                              |

Four rules the table implies:

- **The level is per event, not per call.** `info` is the normal lifecycle, `warn` is degraded but handled (a stale generation, a pruned backup, a rejected sender), `error` is something that failed. `renderer-gone` with reason `clean-exit` — a reload, a quit — is `info`; the other seven reasons are `error`.
- **`handler-error` is the one place a free string appears**, because a thrown message is the only description of an unexpected bug. It is single-line, capped like every string, and scrubbed; `ipc.md`'s rule that the same text is a log detail and never rendered still holds.
- **`scan-failed` names the attempt, not the last good scan.** Its generation is the pass main tried; the code is the closed `scan-failed` or `import-failed` phase, so the state push and the log agree without a message or a path. A thrown pass writes it beside `handler-error`, which keeps the technical detail.
- **`state-invalid` carries issue paths and nothing else.** No channel, because there is one state channel with one producer; no revision, because the state is broken for every revision until a code change lands; no message, because the paths name the bug. They are the same path strings `invalid-request` writes, so a field name greps across both.
- **The renderer's four record kinds map onto four events.** A `DiagnosticRecord` is structured precisely so this mapping is a rename, not a parse.

**Never written**, in any event, at any level: file contents, `SKILL.md` text, frontmatter or descriptions, plugin manifests, MCP `env` or `headers` values (not even masks or digests), a whole `ScanResult`, a whole `WritePlan`, clipboard contents, or any path outside the home directory.

## Paths

- **Inside the home directory**: `~/…`, relative to the home root, with real names — `~/.agents/skills/deploy`. The names are the diagnostic value in a file-manager app, and Q5's alternative (a digested leaf) was rejected for that reason.
- **Outside it**: `<outside-home>` plus the role that named it — `<outside-home> source`. Install sources can live on an external disk, and the basename there is the user's business.
- **The home root is never written.** No line contains `/Users/<name>`, so a snapshot does not carry an account name into an issue thread.

## Redaction

Two layers, in this order.

**Structural.** The writer's parameter is the closed event type above. There is no `message: string` sink and no `details: unknown`, so a literal MCP value has no field to travel in — the same move [ADR-0004](../adr/0004-secrets-never-enter-the-view-model.md) makes where the value is read, applied to the sink. A new field that could carry user content is a change to this document, not a call site.

**The scrub set.** The one remaining path is an interpolated error message or a stack line that quotes a value. So the MCP normaliser registers every literal it is about to mask, and the writer replaces each occurrence in every string field — `message` and `stack` included — with `[redacted]` before the line is written.

- **Only values of 8 characters or more, only from `env` and `headers`.** Scrubbing every `1`, `true` and `production` would corrupt the log while protecting nothing that a four-character digest does not already confirm.
- **Exact substring, case-sensitive**, so a registered `sk-live-9f2…` is removed wherever it appears and nothing else is touched.
- **Process lifetime.** The set is memory only, never persisted, and dies with the process that read the file.

**Stated limits**, in the same spirit as `mcp.md`'s digest rule: a value shorter than 8 characters is not registered; a secret passed as a CLI flag inside `command` or `args` is not registered, because those are the fields `mcp.md` deliberately shows; credentials embedded in a `url` are not registered; `envFile` contents are never read. A log line is also never built by interpolating a file's contents — a thrown message is constructed from codes and identifiers, and a codec that wants to quote a value does not get to.

## Levels, volume and failure

- **All three levels are written in a packaged build.** Volume is bounded by rotation, not by filtering: a session produces dozens of lines, and the `info` lines are the ones that make a snapshot readable.
- **The console mirror is development-only**, for every level, in main only. The renderer never writes a file and never gets a second transport; it reports through `ipc.md`'s channel.
- **No level setting and no environment override.** `HARNSPACE_LOG_LEVEL` is not read in a packaged app — a debug switch that survives packaging is the same mistake production ignoring `ELECTRON_RENDERER_URL` already avoids.
- **At most 20 `scan-problem` lines per scan**, then one `scan-problems-truncated` with the omitted count. The real count still reaches `scan-complete` and the snapshot, so only the per-problem detail is dropped. Without the cap, one unreadable external tree is thousands of lines and a rotation per scan.
- **A stored scan that fails its schema is not rendered.** `last_scan.payload` is validated on read; an invalid row is cleared, `state-invalid` names its issue paths (`payload` when it does not parse), and the state reports no scan until the next import. No partial scan and no invented empty result.
- **Suppression is reported once.** `ipc.md`'s rate limiter (100 reports per kind per window per 10 seconds) writes a single `diagnostic-suppressed {kind, count}` when it next accepts a report for that kind, so a violation storm fills no file. A window starts at that kind's first report and rolls over on the next report after ten seconds; there is no timer.

## Rotation and retention

**Size-based, 2 MB, three files**: `main.log`, `main.1.log`, `main.2.log` — a hard ceiling of roughly 6 MB, three renames, no timers and no date arithmetic.

- **Checked before an append would exceed the cap, and once at launch.** A first line larger than an empty file is written anyway rather than looping.
- **The chain is `main.1` → `main.2`, `main` → `main.1`, and `main.2` is deleted.** A failed rename abandons the attempt and keeps appending to the current file; losing a rotation is recoverable, losing the line is not.
- **No per-session files.** Every line already carries its session id, so attribution survives rotation, and one bounded set of files is one thing to explain.
- **No retention setting, no date rotation, no export.** `scope.md` puts retention editing out of scope, and this document keeps that true.
- **The tail is the only read path.** 64 KB at launch for the session marker below; the snapshot's tail is read through the same parser.

## Sessions and crashes

**The marker is in the log, not in a second store.** At launch, before the first append, read the last 64 KB of `main.log` and find the newest `session-start` and `session-end`. If the newest start has no end after it, write `unclean-shutdown` with the previous session id. No row in `app_meta`, no marker file: a session flag is exactly the kind of state that goes stale when the database is the thing that failed.

- `session-start` is written before the window exists, so it is the first line of every session and carries the version block a snapshot needs.
- `session-end` is written on `will-quit`, with reason `quit` or `restart`.
- A first launch, or a tail with no `session-start` in it, writes no `unclean-shutdown`. Absence is not evidence.

**Renderer death.** `render-process-gone` writes `renderer-gone {reason, exitCode}` and then loads `error.html`, in production and development alike. `did-fail-load` writes `did-fail-load` and does the same. Both are `renderer-host.md`'s behaviour, logged here.

**Main death.** Our own `process.on('uncaughtException')` and `process.on('unhandledRejection')` are registered at the top of the entry, before `ready`. Each writes its record **synchronously** — the event loop may not run again — then calls `app.exit(1)`.

- **Electron's default is worse in both directions.** It installs its own handler that shows a modal "A JavaScript error occurred in the main process" and lets the process keep running in an undefined state: no log line, and a window whose every screen now depends on a main process nobody can trust.
- **Adding our listener silences that dialog**, which is the intended trade. Node's own guidance is that resuming after an uncaught exception is unsafe; logging and terminating is the honest version.
- **Exiting mid-write is safe by construction.** The journal, the staging sibling and the backup exist so that a killed main leaves the old state or the new one; `write-path.md` treats `kill -9` as a supported input, and this is one more way to get it.
- **No exit UI.** Once main is gone the window goes with it and there is nothing to draw; a relaunch is the recovery, and the next launch's `unclean-shutdown` line is the record.

**No `crashReporter`.** Not started, not configured, not imported. With `uploadToServer: false` it still initialises Crashpad, still stores minidumps under `<userData>/Crashpad`, still runs a crash-handler process, and offers no API to read a dump — so the files would accumulate unread until someone deleted them by hand. macOS also writes its own `.ips` reports to `~/Library/Logs/DiagnosticReports` whether or not Electron is involved, and Electron's own documentation warns that a stripped release build's macOS frames are usually wrong. A second, unreadable copy of the same crash buys nothing.

## Copy diagnostics

**One action, in `Settings → About`, beside the version.** Copy diagnostics is not a screen, a setting, or a log viewer; `scope.md` records that the app has no diagnostics surface beyond it.

- **The About copy names the packaged path literally** — `~/Library/Logs/Harnspace/main.log` — and no `logPath` field is added to `AppState`. The snapshot header carries the resolved path instead, which is where an exact path matters.
- **The clipboard is the only destination.** The snapshot is never written to a file, never attached, never sent; `diagnostics:copySnapshot` composes and copies, and resolves `internal` if the clipboard write fails.
- **No Reveal for the log folder.** `RevealTarget` keeps its three kinds; a path the user can read in the snapshot needs no bridge addition.

The snapshot is plain text with LF endings, in this fixed order:

| Section   | Contains                                                                                                                                             |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header    | app version, Electron, Chromium, Node, macOS version, arch, locale, packaged, theme, Setup completed, selected agents, resolved log path, session id |
| State     | per-agent availability, counts per kind, counts per installation status                                                                              |
| Last scan | generation, started and completed timestamps, duration, problem count                                                                                |
| Writes    | only journal rows in `failed` or `unresolved`: id, operation, agent, step, created at, backup id                                                     |
| Storage   | quarantined database paths, backups listed as unusable by id                                                                                         |
| Log tail  | the last 500 lines of the current `main.log`, every level                                                                                            |

- **500 lines, all levels, trimmed at a line boundary.** A bug report without launch, versions, scan summary and write outcome is mostly unreadable, and the user has already chosen to copy.
- **512 KB ceiling.** The tail is trimmed from the front to fit, so a header and a state summary are never dropped to make room for log lines.
- **Resource names can ride along inside `~/…` paths.** That is the accepted cost of a log whose paths are useful, and it is why the cap, the tail and the clipboard-only rule exist together.
- **Nothing else is included**: no index payload, no MCP entry, no plan, no file text, no secret, and no path outside the home directory.

## Consequences

- **One sink, one format, one place to look.** Every runtime fact the app records about itself is in `main.log`; nothing is split between a file, `os_log` and a crash reporter.
- **The snapshot's safety is a property of the type, not of care at call sites.** A secret can reach the clipboard only through a new event field and a missed scrub, and a new event field is a change to this document.
- **`connect-src 'none'` stays literally true.** The sink is `fs`; no module on the log path imports `net`, `http` or `shell`, and a test asserts it.
- **Diagnosis depends on the user copying text.** There is no aggregate data, no symbolicated stack, no remote report — the cost [ADR-0005](../adr/0005-diagnose-from-a-local-log-file.md) records.
- **Volume is bounded by rotation, not by filtering**, so a bug in a scan cannot flood a disk past three files.
- **Development and production resolve different paths**, so a snapshot from a dev build names a path that does not exist on a release install — visible in its own header, which is why the header carries it.
- **The log outlives the index.** Reset, corruption and quarantine change nothing about it, which is what makes it the record of those events.

## Tests this document requires

Written when application code exists; #13 owns when.

1. **Round-trip** — every event kind serialises, parses and re-serialises identically; an event outside the catalogue fails to compile or fails the parse.
2. **Scrub** — a registered value of 8 or more characters never reaches a written line, including inside `message` and `stack`; a 7-character value is not scrubbed, which asserts the stated limit rather than hiding it.
3. **Paths** — a home path becomes `~/…` with its name; a path outside the home becomes `<outside-home>` plus its role with no basename; no line contains the home root.
4. **Rotation** — a file at the cap rotates, three files are kept, the fourth is deleted, a failed rename keeps appending, and a write failure changes no operation's outcome.
5. **Unclean shutdown** — a tail whose newest `session-start` has no `session-end` yields exactly one `unclean-shutdown`; a clean pair yields none; a tail with neither yields none.
6. **Suppression** — 101 reports of one kind in one 10-second window write 100 lines; the 101st is dropped, and the next report that kind accepts after the window writes exactly one `diagnostic-suppressed` with the count and nothing further for the dropped window.
7. **Snapshot** — it contains an injected secret nowhere, includes no `committed` journal row, trims to 512 KB at a line boundary, and resolves `internal` when the clipboard rejects.
8. **Sink isolation** — the diagnostics module imports only `node:fs`, `node:path` and its own types; no `net`, `http`, `https`, `dns` or `shell`.
9. **Refused composition** — a handler throwing the composer's error resolves `internal` and writes exactly one `state-invalid` carrying the same path strings `invalid-request` writes, with no `handler-error`; any other throw writes one `handler-error` and no `state-invalid`.
10. **A failed scan** — a pass that throws writes one `scan-failed` with the attempted generation and closed code, alongside one `handler-error`; the `scan-failed` line carries those fields and no message, path or content.
11. **A corrupt stored scan** — an unparseable or schema-invalid `last_scan.payload` is cleared, writes one `state-invalid` carrying its issue paths, and reads as no scan; no crash and no partial or empty result.
12. **Scan and write detail** — a broken source, a truncated listing and a source error write one `scan-source-error`, at most twenty `scan-problem` lines and one `scan-problems-truncated`; a preview, each journal step, a commit, a failure and a recovery write their event, and none carries a plan path or file content.

## Deferrals

| Deferred                                            | Traced to                                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------ |
| `os_log` and unified logging                        | one sink; Console.app opens a file just as well                          |
| `crashReporter`, minidump collection, symbolication | [ADR-0005](../adr/0005-diagnose-from-a-local-log-file.md)                |
| A log viewer, retention settings, log export        | [`scope.md`](../product/scope.md) puts Settings diagnostics out of scope |
| Per-session log files                               | the session id makes size rotation equivalent                            |
| Forwarding renderer `console.*` into the log        | the four structured records in [`ipc.md`](ipc.md) are the contract       |
| Log lines for a project-scope scan                  | project scope is post-MVP                                                |
