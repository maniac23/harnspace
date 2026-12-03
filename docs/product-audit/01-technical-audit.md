# Agent Hub — Technical audit

**Date:** 2026-11-23
**Scope:** repository root, read-only during the audit. Paths were redacted for publication on 2026-12-03; no finding changed.
**Labels:** **Fact** (verified in code or documentation), **Inference** (reasoned from facts), **Hypothesis** (needs runtime or team confirmation), **Unknown**.

---

## 1. Executive summary

Agent Hub is an unusually disciplined codebase. The architecture is specified first in nine normative documents (`docs/architecture/*.md`) and thirteen ADRs, and the implementation — main process, preload bridge, shared wire types and Vue renderer — tracks those contracts with close to line-level fidelity. The security posture is strong for an Electron application: a custom `app://` scheme with a real origin, a `default-src 'none'` CSP, a strict-origin IPC guard, secrets masked at read, and no path ever crossing the bridge. The write pipeline (plan → backup → stage → atomic rename → verify → journal recovery) is implemented to the letter, including a `kill -9` crash harness. The data layer (better-sqlite3 + Drizzle, with a disposable `last_scan` and durable `managed_installation` / `journal` / `app_meta`) and the quarantine path are real rather than aspirational.

The audit found **no Critical or High-severity correctness or security defect in what is implemented**. The material findings concern gaps between the documented contract and what has shipped, plus distribution readiness:

1. **Observability is partially implemented** (F1) — the `diagnostics:report` channel, the rate limiter, the renderer reporting path and roughly fifteen of the thirty-four catalogued log events are absent. Given ADR-0005 makes the local log the only diagnostic channel, this is the most consequential gap.
2. **Packaging and distribution are MVP-skeleton only** (F2) — version `0.0.0`, `identity: null` (unsigned, not notarised), no auto-update.
3. **One documented behaviour is not implemented**: payload-level (schema-invalid) index corruption is not quarantined as `data.md` requires (F3); it self-heals silently via the launch scan.
4. **Format drift across five external agents is the chief operational risk**, and it is documented rather than detected (F5).
5. **The release criteria sweep is outside CI** (F4).

Note on a premise that appears in informal discussion: `src/renderer/src/views/SkillsPlaceholderView.vue` **is not a dead file**. It is imported at `router.ts:16` and registered as the `''` child of `/skills` (`router.ts:46`) — the "no skill selected" empty state. `PENDING_ROUTE_PATHS` is empty (`routes.ts:32`), so the route table is fully shipped. **[Fact]**

---

## 2. Architecture overview

Three processes and one strict boundary: **[Fact]**

- **Main** (`src/main/`): filesystem, SQLite, the adapter registry and codecs, the pure scan, plans/writes/backups/journal, settings. Owns the schedule (launch, Setup, selection and reset scans).
- **Preload** (`src/preload/`): a frozen `window.agentHub` object built by walking the channel list (`preload/bridge.ts:51-76`). No Zod, no logic, no `ipcRenderer` or `process` leak.
- **Renderer** (`src/renderer/src/`): one Pinia read-model (`stores/app-state.ts`), all derivation in `derive/`, history-mode router over `app://`.
- **Shared** (`src/shared/`): types and Zod schemas only; imports neither Electron nor `fs`.

Key seams:

| Seam                | Module                                                            | Contract                                                                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home-root injection | `src/main/paths.ts`                                               | `AGENT_HUB_HOME` is the only way the app resolves agent paths; a lint rule and `test/unit/import-graph.test.ts` make it the sole reader of `homedir()` (ADR-0007)                        |
| Renderer host       | `renderer-host/scheme.ts`, `request.ts`, `response-headers.ts`    | `app://agent-hub`, `standard` + `secure`, nine handler rules, CSP as a header, `index.html` SPA fallback, `error.html` failure page                                                      |
| IPC                 | `shared/ipc/names.ts` → `channels.ts` → `derive.ts` → `bridge.ts` | Channel names and the `Bridge` type are derived from one registry; main guards, parses strictly, runs, wraps; the renderer parses every reply before the store                           |
| Data                | `src/main/db/`                                                    | WAL, `foreign_keys=ON`, `user_version` skew guard, append-only Drizzle migrations, quarantine for SQLite corruption                                                                      |
| Write               | `src/main/write/`                                                 | `plan.ts` side-effect free → `journal.ts` monotonic states → `backup.ts` manifest-last with three-level verification → `install/remove/restore.ts` → `recovery.ts` launch reconciliation |

---

## 3. Confirmed implementation observations

### 3.1 Process isolation and security

- **CSP** matches the documented string and is asserted by `test/unit/csp.test.ts`. Production policy is `default-src 'none'` … `connect-src 'none'` (`src/main/csp.ts:13-27`); development adds only `unsafe-inline` styles and `ws://localhost:*` (`:34-36`). **[Fact]**
- **Scheme privileges** match the documented table (`scheme.ts:35-52`). The handler enforces method, host, initiator and path-escape rules (`request.ts:53-77`); `resolve()` is anchored on `.` to prevent absolute-path traversal (`request.ts:63-65`). **[Fact]**
- **Trusted-sender guard** is four conjuncts including main-frame identity and the registered window id (`ipc/guard.ts:40-47`). **[Fact]**
- **No generic invoke and no path in any request.** `RevealTarget`, `InstallationRef` and `backupId` are identities (`shared/ipc/state.ts`, `shared/write.ts`); the invoker logs `untrusted-sender` and drops non-allowlisted events (`ipc/registry.ts:34-41`). **[Fact]**
- **Window contract:** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, window-open, webview and permission requests denied (`window.ts:43-76`). **[Fact]**
- **Secrets:** masked at read in `mcp-normaliser.ts` (`registerMaskedLiteral` plus a four-hex digest at `:26,52,66-72`); a log scrub set in `scrub.ts`; no `crashReporter`; log file `0600` inside a `0700` directory (`log.ts:234-240,247-255`). **[Fact]**

### 3.2 Adapter and discovery engine

- Five first-party adapters, validated with Zod at registry import including capability-to-hook and exactly-one-native-skill-source invariants (`registry.ts:18-32`, `shared/adapters/schema.ts:144-188`). **[Fact]**
- Compatibility fan-out is _data_, not code: OpenCode's descriptor lists `~/.claude/skills` and `~/.agents/skills` as `compat` sources before its native `flat-or-nested` source (`opencode/descriptor.ts:25-51`); MCP is four sources over two files and slices (`:70-106`). **[Fact]**
- The scan is a pure function of home root, selection and managed baseline (`scan/scan.ts`), with attribution as a post-pass, shadowing resolution, `Broken > Drifted > Managed > Detected` ordering, and content hashing only where more than one copy of a name exists (`:117-269`). Cancellation resolves to `null` (`:290-302`). **[Fact]**
- Memoisation and caps are confirmed (`skill-source.ts` budget object, `read-cache.ts`). The tree hash is canonicalised byte-identically between scan and backup verification (`scan/tree-hash.ts:58-70` versus `backup.ts`). **[Fact]**

### 3.3 Write pipeline and crash harness

- Install sequence `plan → journal(planned) → free-space → backup(after) → stage → re-hash → rename → verify → record → committed`, with each journal state written _before_ the action it describes (`write/install.ts:96-212`). **[Fact]**
- `rename` is the commit point; the backup manifest is written last under `.tmp-<id>` (`backup.ts:111-188`); verification has three levels (`:428-490`). **[Fact]**
- Recovery implements the documented table, including the "rename happened but not recorded" window and the forward roll of `verified` (`recovery.ts:78-133`). **[Fact]**
- The kill harness uses `AGENT_HUB_ABORT_AT` to write a marker and `SIGSTOP`, after which the test sends `SIGKILL` (`abort.ts:12-30`); the child process runs the real write path outside Vitest (`test/support/write-child.ts`). **[Fact]**

### 3.4 Data layer

- Quarantine covers SQLite-level corruption and version skew, moving `-wal`/`-shm` siblings (`db/database.ts:124-152`); `user_version` is probed by opening read-only first (`:83-102`); `SCHEMA_VERSION = 2` matches the migrations and is asserted by `database.test.ts`. **[Fact]**
- The importer is single-writer with a generation guard and `BEGIN IMMEDIATE` (`importer.ts:25-48`). **[Fact]**
- The single-instance lock is enforced as a data requirement (`index.ts:33-36`). **[Fact]**

---

## 4. Findings

| #      | Severity             | Area                      | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Impact                                                                                                                                                                                                                                                            | Recommendation                                                                                                                                                                                                                                                        |
| ------ | -------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F1** | Medium               | Logging and observability | `diagnostics.md:90-125` lists 34 events; `events.ts:38-74` implements 19. Missing: `scan-source-error`, `scan-problem`, `scan-problems-truncated`, `write-previewed`, `write-step`, `write-committed`, `write-failed`, `write-unresolved`, `journal-recovery`, `plan-stale`, `backup-pruned`, `contract-violation`, `csp-violation`, `renderer-error`, `diagnostic-suppressed`. The `diagnostics:report` channel and rate limiter are absent (`shared/ipc/names.ts:9-24` has 14 channels, none diagnostic). The renderer reports to `console` only (`diagnostics/report.ts:19-26`, `main.ts:25-27`). | Under ADR-0005 the local log and Copy diagnostics are the only diagnosis path, yet write failures, scan problems, renderer errors and CSP violations never reach it. Crash and write-failure diagnosis is degraded.                                               | Tracked by #45/#13, so it is a deferral rather than a defect — but prioritise: wire `diagnostics:report` plus the limiter plus the write/scan/journal emissions. Failed writes are partially covered today by `readProblemJournals` in the snapshot's Writes section. |
| **F2** | Medium               | Distribution              | `package.json:4` `"version": "0.0.0"`; `electron-builder.yml:29-33` `identity: null`, with signing and notarisation documented as out of scope for the MVP; no update dependency in `package.json`.                                                                                                                                                                                                                                                                                                                                                                                                  | An unsigned app meets Gatekeeper friction; `app.getVersion()` returns `0.0.0` in About and on the Dashboard; there is no update path. This blocks real distribution, not the MVP demo.                                                                            | Decide the release posture: real semver, Developer ID signing, notarisation and an update mechanism — or flag `0.0.0` and unsigned prominently to every early tester.                                                                                                 |
| **F3** | Low                  | Data layer                | `data.md:117,172` treat an unparseable payload as a corrupt index that takes the corrupt-file path (quarantine plus disclosure). `openIndexDatabase` (`db/database.ts:38-75`) only detects `SQLITE_CORRUPT`/`SQLITE_NOTADB`. `readIndex` throws on a schema-invalid payload (`importer.ts:69-73`), but the launch scan (`composition.ts:165`, `runNow`) overwrites `last_scan` before any payload is read, so the corruption self-heals with no quarantine and no notice.                                                                                                                            | A schema-invalid index silently becomes blank/Detected with no `db-quarantine` log and no user notice; the one documented disclosure is skipped for this class. Impact is low because the index is disposable and the managed baseline lives in a separate table. | Validate `last_scan.payload` at open, before the window and the launch scan, and route a schema-invalid payload through the existing `quarantineIndex` and notice path.                                                                                               |
| **F4** | Low                  | CI and verification       | `package.json:27` `check` runs format, lint, typecheck, test and packaged e2e; the release-gate criteria sweep (`scripts/sweep.mjs`: performance, offline, keyboard, states, index) is not in `check`, and `.github/workflows/check.yml:44` runs only `pnpm check`.                                                                                                                                                                                                                                                                                                                                  | Performance and offline acceptance criteria (`plan.md` M6) are enforced only by a manually invoked script; a regression can pass CI green.                                                                                                                        | Run `pnpm sweep` or a noise-tolerant subset in CI, or at minimum document that the criteria gate is manual.                                                                                                                                                           |
| **F5** | Medium (operational) | Adapter drift             | `adapters.md:235-247` names inferred locations (Claude plugin layout, Cursor marketplace plugins, the Copilot `mcp.json` path, Cursor skills precedence) and one dated deprecation (Copilot `servers`, removal expected February 2027). Cursor's read path is unverified (`round-trip.md:146-148`). Absence is silent by design (`adapters.md` rule 8).                                                                                                                                                                                                                                              | An upstream format change renders as zero items rather than an error. There is no drift detector; correctness depends on manual re-verification.                                                                                                                  | Re-verify the five-agent matrix against current releases before the release gate, and consider a cheap drift signal (log when a previously present source is absent across launches). Changes `absent` semantics, so it needs an ADR.                                 |
| **F6** | Low                  | Main-thread I/O           | `renderer-host/request.ts:85` uses `statSync` per scheme request.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Negligible for one window; noted only because the codebase is elsewhere scrupulous about synchronous I/O.                                                                                                                                                         | Optional: use `fs.promises.stat`, since the handler is already `async`.                                                                                                                                                                                               |

No Critical or High findings. The absence of correctness and security findings at those levels is itself the headline result: the write path's crash safety and the IPC/secrets boundaries are genuinely well built. **[Inference]**

---

## 5. Facts, inferences, hypotheses, unknowns

**Facts**

- All nine architecture documents and thirteen ADRs exist and are normative; the code cites them in comments and several tests assert document-to-code equivalence (`csp.test.ts`, `database.test.ts`, `bridge-surface.test.ts`, `import-graph.test.ts`, `log-catalogue.test.ts`).
- Fourteen invoke channels and three event channels; the bridge is derived, not hand-written.
- `SCHEMA_VERSION = 2`, two migrations, `readers` added in `0001`.
- End-to-end tests run against the packaged build only (`test/e2e/boot.spec.ts`, roughly twenty tests, `workers: 1`) and cover boot, CSP on the wire, secret masking, single instance, the NotFound and error pages, and settings persistence.
- Write-path crash safety is covered by integration tests plus a real child process, not mocks.
- `SkillsPlaceholderView.vue` is live, not dead.

**Inferences**

- The doc-first style means future features will land with the same "tests imply the contract" pattern; a green build here genuinely means a lot.
- The renderer is treated as untrusted by policy, which is why `diagnostics:report` is the one channel the renderer may use for its own errors — and why its absence is notable.

**Hypotheses (need runtime confirmation)**

- A `.tmp-` backup and a stage directory left by `SIGKILL` _during_ `copyTree` (not at a journal boundary) are both swept by `recovery.ts` (`sweepIncompleteBackups` plus `sweepStage`) — inferred from the sweep code, not from a targeted test.
- The `start({supersede:true})` re-entry in `scan/run.ts:132-138` is correct under serialised scans, but the abort-settle-restart path has no dedicated concurrency test.

**Unknowns**

- Actual performance on a populated home was recorded by `sweep.mjs` at the audit date but not re-run here, and no committed `test-results/sweep/*.json` was inspected.
- Whether the five agents' paths and formats still hold, and at what cadence the team intends to re-verify.
- Whether unsigned `0.0.0` is a permanent MVP posture or a gap to close before release.
- Whether #45 (renderer diagnostics) and #13 (remaining contract tests) have owners or target dates.

---

## 6. Risks and technical limitations

1. **External format drift is the highest product risk.** Correctness depends on five agents' partially undocumented formats. The source model makes a wrong path a one-line correction, but silence on absence means an upstream change looks like an empty inventory. Several adapter footnotes name inferred locations; Copilot's `servers` format has a dated removal.
2. **No telemetry by design (ADR-0005).** Diagnosis depends entirely on a user pasting Copy diagnostics. Combined with F1, the support loop is thin until the remaining events land.
3. **Performance and offline gates are not in CI (F4).** The app promises cold start under 5 s, warm under 2 s, scan under 3 s, filter under 100 ms and zero outbound sockets; only a manual sweep enforces them.
4. **Distribution (F2).** Unsigned, `0.0.0`, no update path.
5. **Single-writer, single-window assumptions.** Fine for the MVP; `data.md:207` already defers multi-window. The renderer holding the whole index is bounded by the scan caps (10,000 entries, 5,000 files), but project scope or large-file features will pressure it.
6. **`git-url` origin is typed and stored but never produced.** Only `local-path` installs exist; `adapters.md:267` defers Git-URL install. The schema supports it without a migration, but it is untested end to end.

---

## 7. Recommended next technical investigations

1. **Close the observability gap (F1).** Confirm ownership and priority of #45/#13, then implement `diagnostics:report`, the rate limiter and the missing write/scan/journal/CSP events, and remove the `console`-only paths in `report.ts` and `main.ts`.
2. **Exercise the recovery edge cases at runtime.** Run the kill harness across all journal states plus a `copyTree`-mid-flight kill, and add a supersede-race test for the scan service.
3. **Validate payload-corruption handling (F3).** Seed a schema-invalid `last_scan.payload`, assert quarantine plus notice, then fix `openIndexDatabase`.
4. **Stand up the distribution pipeline (F2).** Set a version, decide signing/notarisation/auto-update, and re-run the offline part of the sweep against the notarised build, since notarisation can affect launch behaviour.
5. **Re-verify the five-agent matrix** against current agent releases (the census and footnotes were dated roughly two weeks before this audit) and consider a cheap drift detector.
6. **Wire the sweep into CI (F4).** Start with the deterministic parts; shared macOS runners are noisy, so prefer thresholds over hard gates where necessary.

---

## 8. Suggested foundational work

| Work                                                                              | Complexity | Confidence | Notes                                                                                        |
| --------------------------------------------------------------------------------- | ---------- | ---------- | -------------------------------------------------------------------------------------------- |
| `diagnostics:report` + rate limiter + renderer reporting (F1)                     | M          | High       | Contract fully specified in `ipc.md` and `diagnostics.md`; mostly plumbing                   |
| The roughly fifteen missing log events                                            | M          | High       | Event catalogue already typed in the docs; call sites exist                                  |
| Payload-corruption quarantine at open (F3)                                        | S          | High       | One validation plus reuse of `quarantineIndex`                                               |
| Distribution hardening: version, license, signing, notarisation, update path (F2) | L/XL       | Medium     | Product and organisational decisions plus Apple account and certificates; not code-dominated |
| Drift detection and re-verification cadence (F5)                                  | M          | Medium     | Changes the deliberate silent-absence rule, so an ADR is required                            |
| Sweep (or a subset) in CI (F4)                                                    | M          | High       | Noisy on shared runners; may need thresholds rather than hard gates                          |

---

## 9. Paths inspected

- **Manifests and build:** `package.json`, `electron.vite.config.ts`, `electron-builder.yml`, `drizzle.config.ts`, `playwright.config.ts`, `.github/workflows/check.yml`, `.husky/pre-commit`
- **Documents:** `GLOSSARY.md`, all of `docs/architecture/*.md` (9), all of `docs/adr/*.md` (13)
- **Main:** `index.ts`, `composition.ts`, `csp.ts`, `paths.ts`, `app-paths.ts`, `window.ts`, `renderer-host/{scheme,request,response-headers}.ts`, `ipc/{registry,guard,refusal,channels}.ts`, `db/{database,schema,importer,managed,schema-version}.ts`, `scan/{run,scan,tree-hash}.ts`, `adapters/{registry,claude-code/descriptor,opencode/descriptor,mcp-normaliser}.ts`, `write/{service,plan,journal,recovery,install,copy-tree,mutex,records,backup,abort}.ts`, `diagnostics/{log,scrub,events}.ts`
- **Shared:** `agents.ts`, `ipc/{names,channels,derive,bridge,envelope}.ts`, `adapters/schema.ts`, `write.ts`
- **Preload:** `index.ts`, `bridge.ts`
- **Renderer:** `main.ts`, `App.vue`, `router.ts`, `routes.ts`, `views/SkillsPlaceholderView.vue`, `stores/app-state.ts`, `bridge/client.ts`, `diagnostics/report.ts`
- **Tests and scripts:** `test/e2e/boot.spec.ts`, `test/support/{write-child,harness}.ts`, `scripts/{harness.ts,sweep.mjs,check-structure.mjs}`, `drizzle/{0000_initial.sql,0001_journal_readers.sql}`

File counts for `test/unit` (43) and `test/integration` (23) were reviewed; not every file was read line by line.
