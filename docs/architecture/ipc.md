# The IPC contract

What crosses the preload bridge: the one object the renderer may call, the envelope every reply takes, the state it renders from, the events it receives, the preview-and-execute handshake, and where validation happens.

The renderer origin, the window contract and the trusted-sender guard are in [`renderer-host.md`](renderer-host.md); this document is normative for everything that hangs off them. The scan result is [`discovery.md`](discovery.md)'s, the write plan [`write-path.md`](write-path.md)'s, the descriptor [`adapters.md`](adapters.md)'s, the MCP entry [`mcp.md`](mcp.md)'s. Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md).

## Scope

Owned here: the bridge surface and its naming, the envelope and error taxonomy, the app state and its ordering, the event streams, the wire rules and where Zod runs, the write handshake, the diagnostics channel, the process boundaries, module layout, and the tests this contract requires.

Owned elsewhere, and not restated:

| Concern                                                                        | Owner                                                                                                                       |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Renderer origins, scheme handler, CSP, window settings, the guard's definition | [`renderer-host.md`](renderer-host.md)                                                                                      |
| Scan algorithm, result shape, generation, progress emission points             | [`discovery.md`](discovery.md)                                                                                              |
| Write plan, journal states, staging, recovery, retention                       | [`write-path.md`](write-path.md)                                                                                            |
| Backup manifest and verification levels                                        | [`backup-format.md`](backup-format.md)                                                                                      |
| Storing the index, managed records, settings and the setup flag                | [`data.md`](data.md)                                                                                                        |
| What each screen contains, and its empty state                                 | [`skills-ux.md`](../product/skills-ux.md), [`plugins-ux.md`](../product/plugins-ux.md), [`mcp-ux.md`](../product/mcp-ux.md) |
| MCP snippet composition and Copy as JSON's content                             | [`mcp.md`](mcp.md)                                                                                                          |
| Log sink, format, redaction, retention, Copy diagnostics                       | [`diagnostics.md`](diagnostics.md)                                                                                          |
| Error and empty copy                                                           | map's Not yet specified                                                                                                     |

## Terms

- **Bridge** — the frozen object preload exposes as `window.harnspace`: the only thing the renderer can do.
- **Channel** — one named operation or event, `domain:verb`. Names never cross the bridge as data.
- **Wire value** — a value that crosses the bridge, in the restricted shape below.
- **App state** — the single whole-state value the renderer renders from, ordered by `revision`.
- **State revision** — main's counter, bumped on every mutation of that state. Distinct from a scan's `generation`, which is one field of it.
- **Diagnostic report** — a structured record the renderer sends main to be logged.
- **Diagnostic snapshot** — the text `diagnostics:copySnapshot` puts on the clipboard, per [`diagnostics.md`](diagnostics.md).

## The bridge

One frozen object, one function per operation, no escape hatch.

```ts
type Bridge = {
  app: {
    state(): Promise<Result<AppState>>
    completeSetup(): Promise<Result<null>>
    resetIndex(): Promise<Result<null>>
  }
  scan: {
    start(): Promise<Result<null>>
    cancel(): Promise<Result<null>>
  }
  writes: {
    previewInstall(input: PreviewInstallInput): Promise<Result<PreviewOutcome>>
    previewRemove(input: InstallationRef): Promise<Result<PreviewOutcome>>
    previewRestore(input: { backupId: string }): Promise<Result<PreviewOutcome>>
    execute(input: { planId: string }): Promise<Result<WriteOutcome>>
  }
  backups: { delete(input: { backupId: string }): Promise<Result<null>> }
  settings: { set(input: SettingsPatch): Promise<Result<null>> }
  system: { reveal(input: RevealTarget): Promise<Result<null>> }
  mcp: { copyJson(input: { agentId: AgentId; name: string }): Promise<Result<null>> }

  diagnostics: {
    report(record: DiagnosticRecord): void
    copySnapshot(): Promise<Result<null>>
  }

  onStateChanged(listener: (state: AppState) => void): Unsubscribe
  onScanProgress(listener: (progress: ScanProgress) => void): Unsubscribe
  onWriteProgress(listener: (progress: WriteProgress) => void): Unsubscribe
}
```

Five rules:

1. **No generic `invoke`.** A bridge that forwards a channel name from the renderer makes every handler reachable from any injected script by guessing a string, and turns a compile-time contract into a runtime one. The groups here are the whole surface, and a test asserts they equal the channel registry.
2. **No `ipcRenderer`, no `webFrame`, no `process`.** The renderer gets this object and nothing else. `contextBridge.exposeInMainWorld('harnspace', …)` with every group frozen.
3. **Everything is a `Result`.** No function rejects; the one exception is `diagnostics.report`, which is fire-and-forget and returns nothing.
4. **Subscriptions are registered once**, at preload module scope, and return an unsubscribe. A listener per call would leak one IPC listener per component mount.
5. **The preload holds no logic beyond its shape.** It wraps, forwards and fans out, and builds its groups by walking the invoke list; it does not validate, derive a payload, cache or retry.

## The channels

Invoke channels, one per row, every one guarded and validated:

| Channel                    | Request                               | Response         |
| -------------------------- | ------------------------------------- | ---------------- |
| `app:state`                | —                                     | `AppState`       |
| `app:completeSetup`        | —                                     | `null`           |
| `app:resetIndex`           | —                                     | `null`           |
| `scan:start`               | —                                     | `null`           |
| `scan:cancel`              | —                                     | `null`           |
| `writes:previewInstall`    | `{ agentId, from? }`                  | `PreviewOutcome` |
| `writes:previewRemove`     | `{ agentId, sourceId, resourceName }` | `PreviewOutcome` |
| `writes:previewRestore`    | `{ backupId }`                        | `PreviewOutcome` |
| `writes:execute`           | `{ planId }`                          | `WriteOutcome`   |
| `backups:delete`           | `{ backupId }`                        | `null`           |
| `settings:set`             | `SettingsPatch`                       | `null`           |
| `system:reveal`            | `RevealTarget`                        | `null`           |
| `mcp:copyJson`             | `{ agentId, name }`                   | `null`           |
| `diagnostics:copySnapshot` | —                                     | `null`           |

Event channels:

| Channel              | Direction       | Payload            |
| -------------------- | --------------- | ------------------ |
| `app:state-changed`  | main → renderer | `AppState`         |
| `scan:progress`      | main → renderer | `ScanProgress`     |
| `writes:progress`    | main → renderer | `WriteProgress`    |
| `diagnostics:report` | renderer → main | `DiagnosticRecord` |

**Naming is `domain:verb`, and the prefix is the preload group.** It matters only for logs and the registry, since no name crosses the bridge — which is exactly why the registry can enforce it: one prefix per group, one group per prefix, no channel outside the table.

**No path is ever a request.** Reveal, copy and install all take an identity or a backup id; main resolves it and reports `not-found` if it has moved. This is the rule that keeps the bridge from becoming a filesystem API, and it costs one lookup per call.

**State is read once and then pushed.** `app:state` exists for boot; every later state arrives on `app:state-changed`. There is no polling channel and no per-screen query channel: the renderer holds the index, and `scope.md`'s filter is deliberately in memory.

**Main owns the schedule.** Once Setup has completed, a scan starts at launch, when the agent selection changes, and after an index reset. `scan:start` exists for the Settings button, and starting one while a scan runs is `conflict`. Before Setup completes there is no launch scan: Setup's first step is disclosure, so main probes only whether each agent's descriptor roots exist—a directory check that reads no file—and carries those live facts in the state. Setup's own fourth step is the first full pass. `app:completeSetup` records the flag and starts a scoped scan when the stored result does not cover the selection (or none has finished), because skipping every Setup step must converge on the same scanned Dashboard as finishing. `app:resetIndex` clears the derived index, keeps managed records and backups, and starts a scan; it touches no resource on disk. A selection change _before_ Setup completes starts nothing.

**The two identities.** `InstallationRef` names one Installation the way the routes do, and `RevealTarget` is a discriminated union over the three things a Reveal button can point at.

```ts
type InstallationRef = { agentId: AgentId; sourceId: string; resourceName: string }

type RevealTarget =
  | ({ kind: 'installation' } & InstallationRef)
  | { kind: 'source'; agentId: AgentId; sourceId: string }
  | { kind: 'backup'; backupId: string }
```

`resourceName` is the display identity, never a path: a stale name is `not-found`, which is what makes Reveal safe after a rescan has moved things.

**An absent source reveals its nearest existing ancestor.** A source that does not exist is an empty state, not a missing identity: the folder where the user would create it is the useful place to land, and it is still inside the home root. An unknown source id, an Installation whose files have moved, and a pruned backup remain `not-found`.

## The envelope

```ts
type Result<T> = { ok: true; data: T } | { ok: false; error: IpcError }
type IpcError = { code: IpcErrorCode; message?: string }
```

**A call with nothing to return resolves `Result<null>`.** `undefined` cannot cross the wire, and an absent `data` key would be a second envelope shape.

- **Nothing rejects.** Electron serialises an error thrown through `ipcMain.handle` down to its `message` and drops every custom property, so a rejection cannot carry a closed code. It is also easy to forget, whereas a union must be narrowed before `data` is reachable.
- **A handler never throws out.** The registration wrapper catches, logs with the stack (sink [`diagnostics.md`](diagnostics.md)), and returns `internal`. The one exception is the state composer's refusal, which has its own name: `state-invalid` with the issue paths, and no stack.
- **`message` is a log detail.** The renderer never renders it; its copy comes from a `code` → copy map, owned by the still-open empty-and-error-copy decision, exactly as `Problem.message` works in [`adapters.md`](adapters.md). No stack crosses the bridge, ever, in either direction.

### Codes

Closed. A new code is a deliberate change to this table.

| Code               | Raised when                                                                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `untrusted-sender` | the guard in [`renderer-host.md`](renderer-host.md) rejects the event. Logged, then returned                                                                          |
| `invalid-request`  | the request fails its schema, including an unknown key. The renderer sent something main does not understand                                                          |
| `not-permitted`    | the request is well formed but a capability refuses it: installing into a read-only agent, removing an Installation in one, executing a plan whose conflicts block it |
| `not-found`        | an identity resolves to nothing now — a deleted skill, a pruned backup, a source path that is gone                                                                    |
| `conflict`         | a scan or a write is already running. Rejected, never queued                                                                                                          |
| `plan-stale`       | the plan id is unknown, used, expired, or was invalidated by an import                                                                                                |
| `internal`         | a handler or the state composer threw. A bug, logged, never a control-flow branch                                                                                     |

One appendix entry: **`contract-violation`** is generated by the renderer when a response fails its schema. It is never sent by main; it exists so that a broken reply produces a diagnostic instead of a half-populated store.

**Disk problems are data, not codes.** A malformed `SKILL.md`, an unreadable source, a truncated listing and an unusable backup all arrive inside the state or inside a plan as `Problem`, `kind-*` outcomes and `conflicts`. The code list is only about the call.

## Wire rules

Every value that crosses the bridge is JSON-shaped: `string`, finite `number`, `boolean`, `null`, array, plain object. No `Date` (ISO 8601 strings), no `Map` or `Set`, no `BigInt`, no `undefined` (omit the key), no class instances, no functions, no symbols.

That is one shape for all four consumers — structured clone, the Zod schemas, the log record and a fixture file — so a value that survives one survives all of them. It is also what [`adapters.md`](adapters.md) already requires of a descriptor, extended to everything else.

**One schema pair per channel**, in one registry:

```ts
type ChannelContract<I, O> = { request: ZodType<I>; success: ZodType<O> }
```

Types come from the schemas via `z.infer`; there is no hand-written duplicate to drift. The domain types are wire types: `AppState` embeds `ScanResult`, `Installation`, `ParsedResource`, `Problem` and `AdapterDescriptor`, and `WritePlan` is reused verbatim. Their schemas live in `src/shared/`, and discovery, adapters and the write path import them rather than declaring a second copy — the same refusal of duplicate representations that the CSP string and theme tokens already follow.

| Side     | Parses                                                            | On failure                                                             |
| -------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| main     | the request, **strict**                                           | `invalid-request`; nothing else runs                                   |
| main     | the state it composes, **strict**, before returning or pushing it | `state-invalid` with issue paths, logged; the call resolves `internal` |
| renderer | the response's `data`, before it reaches the store                | `contract-violation`, reported, store untouched                        |

Strict means an unknown key is rejected, not stripped: a field main silently ignores is contract drift, and this is the only place it can be caught.

**Main parses what it composes, once, at composition; the renderer parses what it receives.** The state is the one outbound value main builds rather than forwards, so the composer parses it before returning or pushing it: a composition that fails is refused, logged as its own event naming the offending paths, and resolved as `internal`, rather than surfacing as a renderer that quietly stops updating ([ADR-0008](../adr/0008-parse-the-state-where-it-is-composed.md)). Handler output that main only forwards is not parsed again — the renderer's inbound check is its boundary. Validation therefore behaves identically in development and in a packaged app, the same reason production ignores `ELECTRON_RENDERER_URL`, and there is no dev-only `parse`.

## The app state

```ts
type AppState = {
  revision: number
  appVersion: string // ADR-0006
  setupCompleted: boolean
  settings: Settings
  availability: readonly { agentId: AgentId; isAvailable: boolean }[] // live directory probe, not a scan result
  adapters: readonly AdapterDescriptor[]
  scan: ScanResult | null // null until the first import completes
  lastScanOutcome: LastScanOutcome | null // the last pass, import or failure
  backups: readonly BackupSummary[]
  backupsPruned: number // this launch's retention count, so the count outlives the sheet
  recoveries: readonly {
    journalId: string
    operation: 'install' | 'remove' | 'restore'
    action: 'failed' | 'committed' | 'unresolved'
    from: JournalState
    to: JournalState
    backupId?: string // only an unresolved rollback names the kept backup
  }[] // journals reconciled by this launch's recovery pass
}

type LastScanOutcome =
  { kind: 'ok'; generation: number } | { kind: 'failed'; generation: number; code: 'scan-failed' | 'import-failed' }

type Settings = {
  theme: 'light' | 'dark' | 'system'
  agentSelection: readonly AgentId[]
}

type BackupSummary =
  | { id: string; usable: false }
  | {
      // the manifest minus `entries` and `previousRecord`
      id: string
      usable: true
      createdAt: string
      operation: 'install' | 'remove' | 'restore'
      agentId: AgentId
      sourceId: string
      resourceName: string
      targetPath: string
      targetExisted: boolean
      phase: 'before' | 'after'
      layout: 'tree' | 'file'
      status: InstallationStatus | 'absent'
      fileCount: number
      totalBytes: number
    }

type SettingsPatch = { theme?: Settings['theme']; agentSelection?: readonly AgentId[] }
```

- **`settings:set` is partial and strict.** A theme outside the union or an `agentId` outside the registry is `invalid-request`; main writes, bumps `revision` and pushes, and — when the selection changed after Setup — starts a scan. Nothing is applied optimistically: the push is what turns the lights down. A state the composition refuses resolves `internal` and pushes nothing; the write stands and is not rolled back.
- **`revision` orders the state.** Main bumps it on every mutation — an import, a write, a settings change, a backup deletion — and the store applies a push only when `revision` is greater than the one it holds. Last-writer-wins would let a late push undo a newer one; a scan `generation` cannot order a settings change, which is why there are two numbers and only one meaning each.
- **A state push carries the whole state**, so there is no patch protocol to get wrong. It is a few megabytes at the stated caps, sent once per scan and once per write.
- **Every import pushes, even one that changed nothing**, because the bump is what ends the progress display.
- **`lastScanOutcome` is the last pass, not the last import.** A failed pass leaves `scan` at the last good import, records the attempted generation and a closed `code`, and still pushes: the revision bump ends the busy display while every screen keeps its rows. The next successful import replaces it with `ok` at the imported generation. No failure message crosses the bridge; the log carries `scan-failed` (`diagnostics.md`).
- **A committed write sheet closes only on a newer successful scan that confirms its plan.** A newer failure keeps the sheet open with a Rescan action; a successful scan whose Installation status disagrees with the plan keeps it open with the observed status. A revision bump from settings or a backup deletion is not scan evidence.
- **The renderer derives everything else**: counts, the attention list, section order, the filter, the detail panes. Main computes only what needs the filesystem or the database. Two implementations of "needs attention" would be one too many.
- **`adapters` is the registry**, so `Settings → Agents` renders without a scan and a deselected agent still appears there, per `discovery.md`.
- **`backups` is the manifest without its file entries**, plus `usable`: whether the manifest parses and `formatVersion` is understood. A usable summary carries every field above; an unusable one carries its id and nothing else, because there is nothing to state. It is listed rather than hidden: a backup the list omits is one the user can neither restore nor delete (`backup-format.md`). Entries, sizes and hashes are verified when a restore is previewed, not when a list is drawn.
- **`backupsPruned` is this launch's retention count.** Retention runs after a write's follow-up scan, which is also what pushes the state that closes the write sheet, so the count would otherwise be set and discarded in one tick. It is a session fact, not durable: a relaunch starts at zero, and the list itself is the durable truth.
- **`recoveries` is this launch's reconciliation, not a history.** It carries one summary per journal the launch settled, with the action and the states moved between; an empty array means nothing was interrupted, and the Dashboard renders no notice. It is a session fact: recovery has already advanced the journal, so the next launch starts empty whether or not the notice was dismissed. No path or file content crosses the bridge; `backupId` appears only for an `unresolved` rollback, because that is the one the user can act on.

## Events

```ts
type ScanProgress = { generation: number; agentId: AgentId; sourceId: string; index: number; total: number }
type WriteProgress = { planId: string; operation: 'install' | 'remove' | 'restore'; state: JournalState }
```

- **Progress is advisory and lossy.** Neither stream has a terminal message: completion is the state push, so a dropped event cannot strand a screen in a busy state.
- **Each event names what it belongs to** — a generation, a plan id — and the renderer ignores anything it is not tracking. A cancelled scan emits nothing further and produces no state push; the resolved `scan:cancel` is what clears the display.
- **Events are sent only to registered windows.** Main keeps the set of windows it created, per the guard, and never broadcasts over `webContents.getAllWebContents()`.
- **A few dozen events per scan at most.** Sources, not files, so no throttling is needed; a write emits one per journal state.

## The write handshake

`write-path.md` says the plan shown is the plan executed. The renderer therefore never holds the plan:

```ts
type PreviewOutcome = { kind: 'cancelled' } | { kind: 'planned'; planId: string; plan: WritePlan }

type PreviewInstallInput = { agentId: AgentId; from?: InstallationRef }
```

- **Main keeps the plan** under a single-use `planId` and returns it for display. Sending it back would make the immutable artefact mutable in transit, in the one process the design treats as untrusted.
- **The sheet is main's, inside the call.** `previewInstall` without `from` opens `dialog.showOpenDialog` itself, so the chosen directory never travels to the renderer and back. A dismissed dialog is `{ kind: 'cancelled' }`, not an error. With `from`, the source is an existing Installation — the "install to another agent" variant — and cancellation is impossible.
- **The remove and restore previews share this handshake.** Remove's sheet lands with the Skills section (#40); restore's lands with `Settings → Backups` (#41). A restore whose backup cannot be read at all is `not-permitted` with no plan; one whose manifest parses but whose files fail verification is a blocked plan, so the sheet can name the corrupt backup instead of refusing with nothing to show.
- **A plan is invalidated** by any import, by any write starting, after ten minutes, and by being executed once. An invalidated id is `plan-stale` when executed; the preview UI offers its button again.
- **Execution consumes the id before touching disk**, so a crash cannot leave a replayable plan.
- **`writes:progress` emits the journal state before the action it describes**, matching the journal's own rule, and the renderer shows those states rather than inventing its own steps.
- **`execute` resolves when the write is committed or has failed**, and a failure is data, not a code:

```ts
type WriteOutcome =
  { status: 'committed'; pruned: number } | { status: 'failed'; journalId: string; step: WriteStep; backupId?: string }

type WriteStep = 'plan' | 'backup' | 'stage' | 'swap' | 'verify' | 'commit' | 'rollback'
```

The step names the write path's own sequence, so the moment-of-failure message can be specific without a second taxonomy. An `unresolved` write is `failed` with `step: 'rollback'`; its backup is named and Reveal is the way out. The retained backup and the next scan's condition are the other two surfaces `write-path.md` promises. A committed write carries `pruned`: the backups retention deleted after the follow-up scan, so the count is shown where the outcome is shown (`write-path.md`, Retention).

**A scan and a write never overlap.** `scan:start` during a write is `conflict`, and `writes:execute` during a scan is `conflict`, because an import that lands mid-write observes a torn tree and would leave the next `app:state` describing a directory that is about to be renamed. Main serialises the two; the UI's busy state is the cost, and neither operation runs long.

## Conflicts and warnings

`WritePlan` is reused whole, and its `conflicts` and `warnings` are closed unions so the preview's copy map can be exhaustive. The cases come from [`write-path.md`](write-path.md)'s prose, named once here:

| Conflict                | Case                                                                  |
| ----------------------- | --------------------------------------------------------------------- |
| `target-exists`         | a skill of the same name is already in the target                     |
| `target-absent`         | a remove or restore target is gone                                    |
| `target-outside-home`   | the target is not below the home root                                 |
| `target-unreadable`     | the target cannot be read or hashed                                   |
| `agent-unavailable`     | the target agent's own root directory is absent                       |
| `source-absent`         | the chosen source directory is gone                                   |
| `source-not-directory`  | an install source is not a directory                                  |
| `source-invalid`        | the source’s `SKILL.md` or frontmatter fails the target agent’s rules |
| `source-unreadable`     | the source cannot be read or hashed                                   |
| `escaping-symlink`      | a symlink inside a tree resolves outside it                           |
| `backup-absent`         | the chosen backup has no manifest                                     |
| `backup-corrupt`        | the chosen backup fails verification                                  |
| `backup-unknown-format` | the chosen backup is a newer format than this build understands       |

| Warning                  | Case                                                        |
| ------------------------ | ----------------------------------------------------------- |
| `source-parent-absent`   | an install will create its target's absent parent directory |
| `restore-recreates-path` | a restore will recreate paths that no longer exist          |
| `restore-file-drifted`   | a restore will replace files that changed since the backup  |
| `restore-deletes-path`   | a restore will delete paths the backup does not hold        |
| `near-cap`               | the tree is over the file or size cap                       |

A conflict blocks: the plan has no execute step, and executing it anyway is `not-permitted`.

## The diagnostics channel

`renderer-host.md` obliges the renderer to log every security-policy violation, and there is no other path to the sink. One fire-and-forget channel, no reply:

```ts
type DiagnosticRecord =
  | {
      kind: 'csp-violation'
      directive: string
      blockedURI: string
      sourceFile?: string
      line?: number
      column?: number
      disposition: string
    }
  | { kind: 'renderer-error'; name: string; message: string; stack?: string }
  | { kind: 'unhandled-rejection'; message: string }
  | { kind: 'contract-violation'; channel: string; issues: readonly { path: string; code: string }[] }
```

- **Structured, never a pre-formatted line**, so [`diagnostics.md`](diagnostics.md) can change the format without touching the renderer.
- **Guarded and dropped silently** when the sender is not trusted: an `on`-style message cannot return a code.
- **Parsed strictly before it is written.** The payload is the closed `DiagnosticRecord` union in `src/shared/`, so a report whose `kind` is outside the four is `invalid-request` and never names a log event.
- **Rate-limited in main** — a fixed budget per kind per window, 100 reports per 10 seconds, with the suppressed count logged once. A violation storm must not fill a log file.
- **The sink, format, redaction and retention are [`diagnostics.md`](diagnostics.md)'s.** The obligation to report is [`renderer-host.md`](renderer-host.md)'s; the transport is this document's.

The other direction is one call. **`diagnostics:copySnapshot`** composes the snapshot in main and puts it on the clipboard, resolving `null` or `internal` — the second clipboard write in the bridge, and the only channel that reads the log back. Its content, its section order and its 512 KB ceiling belong to [`diagnostics.md`](diagnostics.md); this document owns the channel, its schema pair and its `internal` on a failed clipboard write.

## Process boundaries

| Concern                                                                                                                      | Lives in      |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Filesystem, SQLite, the registry and codecs, the scan, plans, writes, backups, the journal, the settings store               | main          |
| Channel names, wrappers, subscription fan-out                                                                                | preload       |
| Derivation — counts, attention, ordering, filtering, grouping, detail panes — plus view state, theme application and routing | renderer      |
| Types, Zod schemas, the envelope, the error codes, capability affordances                                                    | `src/shared/` |

Four consequences that are rules rather than observations:

- **The renderer cannot act on anything it is told.** Paths arrive as output for display and Reveal; no channel accepts one.
- **The preload bundles no Zod.** It imports channel names from a dependency-free module, so the schemas and their weight never enter the sandboxed preload.
- **Shared code imports neither Electron nor `fs`.** It is types, schemas and pure functions, which is what lets both ends and the tests use the same file.
- **The renderer's clock is the revision.** A screen is stale exactly when its revision is older than main's, and nothing else needs a timestamp.

## Module layout

```
src/shared/ipc/names.ts          // channel names and groups; zero imports
src/shared/ipc/channels.ts       // the registry: channel → { request, success }
src/shared/ipc/envelope.ts       // Result, IpcError, IpcErrorCode
src/shared/backups.ts            // BackupSummary and BackupRef, the list's wire shape
src/shared/journal.ts            // journal states and the recovery summary; a leaf both write.ts and ipc/state.ts read
src/shared/ipc/state.ts          // AppState, Settings, InstallationRef
src/shared/ipc/events.ts         // ScanProgress and the advisory event shapes
src/shared/ipc/derive.ts         // group, method, arguments and reply derived from one channel
src/shared/ipc/bridge.ts         // the Bridge type, computed from the registry
src/shared/diagnostics.ts        // DiagnosticRecord and its closed union schema
src/shared/scan.ts               // ScanResult and its counts-bearing entities
src/shared/write.ts              // WritePlan, preview outcome, write outcome and progress
src/preload/bridge.ts            // the frozen object, built by walking the invoke list
src/preload/index.ts             // the three subscriptions, wired to ipcRenderer
src/main/ipc/guard.ts            // the trusted-sender check
src/main/ipc/registry.ts         // guard → parse → wrap → handle; one path for every channel
src/main/ipc/diagnostics-report.ts // the one fire-and-forget channel, guarded and rate-limited
src/main/ipc/channels.ts         // registration per contract row, and the state push
src/main/ipc/handlers/<group>.ts
src/main/composition.ts          // settings, state source, handlers and the invoker; the launch's only entry
src/main/state/app-state.ts      // revision and the whole-state composer
src/main/state/recoveries.ts     // the launch's RecoveryResult → wire recovery summary
src/main/diagnostics/log.ts      // the sink: serialise, scrub, rotate, append
src/main/diagnostics/snapshot.ts // the copied text
src/renderer/src/bridge/client.ts // invoke, never reject, parse the reply
src/renderer/src/stores/app-state.ts // the one read model
```

## Consequences

- **Adding a channel edits the channel table, a handler and a call site.** The registry's path, the preload object and the `Bridge` type are built once from `invokeChannels`, so none of them needs a per-channel edit; the handler in `composition.ts` and the renderer's wrapper remain deliberate writes. A missing schema, a missing handler or a name that breaks `domain:verb` fails the tests rather than review.
- **One read model.** No screen can invent a second shape for the same data, and a new screen needs no IPC change.
- **The renderer holds the index in memory.** That is the price of per-keystroke filtering and a single state push, and it is bounded by the scan's caps.
- **Validation has no development mode.** What the dev build checks is what the packaged build checks.
- **Error copy is a map from a closed union**, so the copy decision can land later without touching the contract.
- **A second window would need no contract change.** The push targets registered windows; the guard already scopes by origin and `webContents`.

## Tests this contract requires

Written when application code exists; #13 owns when.

1. **Registry completeness** — every invoke bridge function has a channel, a request schema, a success schema and a handler; the one report direction has a channel and a record schema but no reply; no handler names a channel outside the registry; every name matches `domain:verb` and its group prefix.
2. **Nothing rejects** — for every channel, a malformed request resolves `{ ok: false }`; a handler that throws yields `internal` with no stack on the wire.
3. **Strictness** — a request carrying an unknown key is `invalid-request`, and a request missing a required key never reaches a handler.
4. **Guard first** — an invoke from a non-allowlisted frame returns `untrusted-sender` and touches no disk; a report from one is dropped and logged.
5. **Wire round-trip** — a fixture `AppState` parses against its schema and survives `structuredClone` unchanged, which is the assertion [`adapters.md`](adapters.md) already makes for descriptors, extended to the whole state.
6. **Contract violation** — a response that fails its schema produces a `contract-violation` diagnostic and mutates no store.
7. **Plan lifetime** — executing twice is `plan-stale`; an import or a second write between preview and execute is `plan-stale`; an expired id is `plan-stale`.
8. **Progress cannot strand** — a scan that is cancelled emits no further progress and no state push; the next state push ends any progress display.
9. **Surface** — the exposed bridge keys equal the registry's groups, and `ipcRenderer`, `process` and `require` are absent from the renderer's global.
10. **Boot** — the Playwright `_electron` test's first paint already shows Dashboard counts, which is the only place the pre-mount `app:state` call can be observed.
11. **Composition refused** — a state that fails its own schema is refused where it is composed: the call resolves `internal`, exactly one `state-invalid` event carrying the offending paths is logged, no stack reaches the wire and nothing is pushed.
12. **Disclosure before the scan** — a fresh install's first `AppState` carries live availability and `scan: null`, no `scan-start` is logged before Setup completes, and completion starts exactly one scoped pass.
13. **A failed pass keeps the last scan** — a pass that throws pushes `{ kind: 'failed', generation, code }` while `scan` still names the last imported generation; the index and outstanding plans are unchanged; the next import clears the failure and advances the generation.
14. **The committed sheet waits for scan evidence** — a newer failed pass or an unchanged generation leaves it open; a newer successful scan that confirms the plan closes it, and one that reports another status keeps it open with that status.
15. **Recovery is a session fact** — the launch's `recoveries` carries one summary per settled journal with no paths, is empty on the next composition, and its `backupId` appears only for an unresolved rollback.
