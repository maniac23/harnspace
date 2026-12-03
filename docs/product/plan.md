# The plan

The risk register and the build sequence for the MVP. It names the assumptions that would force expensive rework if they are wrong, the spike that retires each, and the order the app gets built in with what is demoable at every milestone.

[`scope.md`](scope.md) decides what ships; this document decides what is risky and what comes first. Where each agent keeps its files is [`docs/research/agent-resource-formats.md`](../research/agent-resource-formats.md); the stack evidence and its twelve traps are [`stack-verification.md`](../research/stack-verification.md). Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md).

## How to read this

- **Ranking is the cost of late discovery, not probability.** A risk is T1 when a wrong answer invalidates several normative documents, T2 when it rewrites one subsystem, T3 when it is contained to a screen, a copy string or a token. Likelihood only breaks ties. No numeric scores — a three-part guess styled as arithmetic is still a guess.
- **A row earns its place only if, when it lands, it changes the milestone order or the scope.** Polish, copy and accessibility are named once as a group and excluded.
- **Spikes are throwaway.** Each retires one risk with evidence, not opinion. The evidence is a built artefact, a measurement or a passing harness; the verdict is one line in this register. Only S1 and S3 leave code behind, and only the harness pieces they name.
- **Order pulls the latest-detecting risks forward.** A risk whose first symptom appears in the last milestone is paid for in rewritten documents; the sequence is arranged so that as few risks as possible are still open when the UI is built.
- **No dates, no day estimates.** Sizes are S, M and L. Spike budgets are the only time boxes, because a spike that overruns is itself the finding.
- Command names in the demo scripts are indicative until M0 fixes them.
- Tests are described in their own documents — `discovery.md`, `adapters.md`, `data.md`, `ipc.md`, `mcp.md`, `renderer-host.md`, `write-path.md`, `backup-format.md`, `diagnostics.md`, `skills-ux.md`, `plugins-ux.md`. This document says only _when_ each list is written, never what the tests assert.
- **The plan is not normative for architecture.** Amending a normative document is an ADR. If a spike overturns one, that earns an ADR, not an edit here.

## The risk register

### T1 — a wrong answer reshapes the architecture

| #                       | Assumption at stake                                                                                                                                                                                                                                                                  | What breaks if it is wrong                                                                                                                                                             | Earliest detection                                        | Retired by                                | Stop rule                                                                                                                                                                                                                                     | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **R1 Packaged build**   | electron-vite 6, Electron 45 and electron-builder 26 together ship this app: `app://` with `createWebHistory`, the CSP header, generated SQL migrations read from `extraResources`, an unpacked `.node`, a pinned `build.target`, and a Playwright boot test against the built main. | `renderer-host.md` (scheme, handler, CSP, startup order, ADR-0002), `data.md` (migration launch sequence, quarantine), `ipc.md` test 10, and `scope.md`'s Launch and Offline criteria. | M0, day one                                               | **S1**                                    | A packaging ADR lands before feature work: migrations as a bundled module instead of `extraResources`; hash history only if the scheme itself fails, which supersedes ADR-0002.                                                               | partly retired, #16: `app://` + `createWebHistory`, the CSP header and the pinned target ship; migrations and the unpacked `.node` are #18                                                                                                                                                                                                                                                                                                                               |
| **R2 Scan performance** | One synchronous, pure, full pass in main reads five agents' sources and hashes managed installs within 3s over 5,000 files, never blocking the UI longer than 100ms, memoised by (resolved path, slice), cancellable between sources and batches.                                    | `discovery.md` (purity, generation, checkpoints), the `ipc.md` progress contract if a worker thread and transferable state are needed, and `scope.md`'s Scan criterion.                | S2 before M1 code lands; M1 proves it in-app              | **S2**, then M6 on the real home          | A worker thread is M1 work, never a deferral. If it still exceeds 3s, amend the criterion by issue with the measurements; never add incremental scanning.                                                                                     | **retired, #31**: real home read-only (403 files, 19 sources, 243 installations, 51 manual skills): cold 45.8 ms, warm p50 17.8 ms / p95 27 ms over 50 runs, longest main-thread block 6 ms, cancel latency ≤0.1 ms, memo 328 hits / 188 misses (309 hits over 103 keys under `~/.agents/skills`, three hits each for the shared list, walks and `SKILL.md` reads); 5,000-file projection 335 ms. Inside 3 s and 100 ms, so no worker thread; harness throwaway per #31. |
| **R3 Fixture `HOME`**   | Every path resolves through one injected home root, so no test and no write can reach a real agent directory.                                                                                                                                                                        | The Tests criterion, every codec, plan, backup and restore test — and the developer's own `~/.agents/skills`. Retrofitting the seam touches every module that reads a path.            | S3 in M0; any `os.homedir()` after M0 is a review failure | **S3**                                    | The ban is mechanical — a lint rule plus an import-graph test, not a convention. No write-path code merges before it exists; a violation found late freezes merges until it is fixed.                                                         | retired, #19: `paths.ts` owns the injected home root, seeded from `HARNSPACE_HOME`, which is what the architecture documents mean by "`HOME` overridden" ([ADR-0007](../adr/0007-fixture-home-is-harnspace-home.md)); `HOME` itself is pointed at a throwaway tree too; a lint rule and an import-graph test refuse a real-home API outside it, and the suite throws rather than falling back                                                                            |
| **R4 Demo environment** | Three writable agents can be exercised against real agents on this Mac. As of 2026-11-17 it is false: `~/.claude` and `~/.cursor` are absent, and `~/.config/opencode/skills` does not exist while `~/.config/opencode` does.                                                        | `scope.md`'s round-trip criterion, the M4 and M6 gates, and the claim that a neutral directory really feeds Cursor and OpenCode.                                                       | S4, before M4                                             | **S4**, then the M4 and M6 demonstrations | Install the missing agents. If Cursor stays out, the round-trip gate names Claude Code, Codex and OpenCode, and the plan records Cursor as unverified. Amend `scope.md` by its own issue; never claim verification this document cannot show. | **retired, #20**: [census](../research/agent-directories-census.md) — **three real agents**: Claude Code, Codex and OpenCode are available, `~/.agents/skills` feeds four readers, and the two absent skill sources are created by the first install. Cursor was installed the same day; its read path was [verified by its own Customize list on 2026-12-02](round-trip.md#cursor-read-path-verified).                                                                  |
| **R5 Crash safety**     | Sibling staging plus `rename` plus a hash re-check plus a journal that rolls forward only from `verified` leaves either the old tree or the new one under `kill -9` at any state on APFS, and `rename` onto a non-empty directory fails without loss.                                | `write-path.md`'s sequences, its recovery table and its five principles; the `ipc.md` `WriteOutcome` steps; `scope.md`'s Writes criterion.                                             | S5's assertions in M3, before any preview UI exists       | **S5**                                    | A write-path ADR before any screen depends on it. If rename semantics differ from the design, move to copy-then-rename-directory and re-derive the recovery table.                                                                            | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

### T2 — a wrong answer rewrites one subsystem

| #                                | Assumption at stake                                                                                                                                                                                                                                                                                           | What breaks if it is wrong                                                                                                                            | Earliest detection                                   | Retired by         | Stop rule                                                                                                                                                                                                            | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R6 Real formats**              | The documented on-disk shapes match reality for all five agents and three kinds — Cursor's `mcp.json`, Copilot's user `mcp.json` and deprecated `servers`, OpenCode's inverted legacy `mcp` shape, the plugin manifests.                                                                                      | `mcp.md`'s per-agent normalisation and transport derivation, the `adapters.md` codecs and matrix footnotes. The descriptor and source model survives. | S4's census; M2 fixtures                             | S4, M2             | Cut in the order below: Copilot, then Cursor. A source inferred wrongly degrades to `absent`, which is why absence is silent.                                                                                        | **partly retired, #20**: the [census](../research/agent-directories-census.md) confirms Codex's and OpenCode's shapes on real files; the five findings are decided in [ADR-0009](../adr/0009-vendor-managed-packs-are-not-sources.md), [ADR-0010](../adr/0010-finder-junk-is-not-part-of-a-skill.md) and [ADR-0011](../adr/0011-an-empty-config-file-is-an-empty-source.md). the census leaves Claude Code's and Cursor's read paths unobserved; the 2026-12-02 round trip observed both, plus Cursor's MCP file. |
| **R7 Neutral-directory removal** | One install in `~/.agents/skills` is Managed for Codex and Detected for Cursor, OpenCode and Copilot, and a remove that names its other readers is honest and acceptable.                                                                                                                                     | `write-path.md`'s `otherReaders`, the managed record keyed by (agent, path), and the install variant in `scope.md`.                                   | M2 shows the fan-out; M4's remove demo proves it     | M4                 | Keep the preview's reader list and the backup as the safety net. Attribution beyond "every agent that loads it" stays deferred; changing it needs an ADR.                                                            | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **R8 Plugin depth**              | A plugin bundle can be walked inside the scan budget to count its own skills, commands, subagents, hooks and MCP servers and to find its newest file, without following a symlink outside it; OpenCode's JS/TS modules stop at name and location ([ADR-0015](../adr/0015-plugin-detail-reads-the-bundle.md)). | The plugin codec, `discovery.md`'s caps, `adapters.md`'s bundle rules, and `scope.md`'s Plugins section.                                              | M1 fixtures; M2 against the real home                | M2                 | Plugins are the first thing cut. If the walk blows the scan budget, the contents come out and the detail keeps the manifest, path, version, source and Reveal; a bundle's contents are not worth the Scan criterion. | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **R9 `_electron` limits**        | Playwright can launch the packaged main entry, stub native dialogs and assert the first paint carries state.                                                                                                                                                                                                  | `ipc.md` test 10, `renderer-host.md`'s packaged-load test, and the M6 gate.                                                                           | S1                                                   | S1, M6             | E2E stays a boot test plus one flow; the round-trip is manual by decision, so automation is never the gate.                                                                                                          | retired, #16: `_electron` launches the packaged binary, and it is the only way to reach the `app://` branch                                                                                                                                                                                                                                                                                                                                                                                                       |
| **R10 Format drift**             | Agents do not change their on-disk formats before release. The evidence is dated 2026-11-17 and Copilot's `servers` format is deprecated with removal expected in February 2027.                                                                                                                              | Every codec and `mcp.md`'s transport rules.                                                                                                           | Re-check before M6; M2 fixtures pin today's shapes   | M6                 | Re-verify the five agents before the release gate and drop a source rather than guess at a changed file.                                                                                                             | retired, #136: the five agents were re-walked on 1.0.0; Cursor write path is absent by design. Copilot servers stays until upstream removes it.                                                                                                                                                                                                                                                                                                                                                                   |
| **R11 Renderer holds the index** | A whole `AppState` push of a few megabytes at the caps, and per-keystroke in-memory filtering, are both fine.                                                                                                                                                                                                 | `ipc.md`'s single-push model and `scope.md`'s Filter criterion.                                                                                       | M2 against the real home and a capped synthetic tree | M2, re-measured M6 | Amend the push or the filter by issue; never add a per-screen query channel.                                                                                                                                         | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

### T3 — named once, excluded

Chrome and glass on Tahoe (vibrancy, the click-through limit in #1335), empty and error copy and tone, the layout details of screens no ticket owns, keyboard reach, and the icon set. None changes the milestone order or the scope, so none earns a row. The unowned screens are not risks but _inputs_: each owning milestone starts with a throwaway static mock under `docs/prototypes/`, agreed in conversation before its code — Dashboard and Agents in M1 (their states are [`dashboard-ux.md`](dashboard-ux.md)'s), the MCP view in M2, About and Copy diagnostics in M5, copy and tone swept in M6. The mock freezes at agreement: it is the agreement, not a preview of the build.

## Spikes

| Spike                           | Retires | Evidence it must produce                                                                                                                                                                                                                                                                                                                            | Budget |
| ------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| **S1 Packaged smoke build**     | R1, R9  | A `electron-builder --dir` app that boots `app://harnspace` under the header CSP, round-trips `app:state` through the guard and both schemas, opens SQLite with a generated migration read from `extraResources`, writes one log line, and passes a Playwright `_electron` boot test — plus a one-page verdict on which of #10's traps bit and how. | 1 day  |
| **S2 Real-home scan benchmark** | R2      | The read-only scan run against this Mac's real home from the fixture harness: p50 and p95 wall time, memoisation hits on `~/.agents/skills`, cancel latency, longest main-thread block, tree statistics.                                                                                                                                            | 1 day  |
| **S3 Fixture `HOME` harness**   | R3      | `createFixtureHome()`, one integration test that performs a write and asserts it landed inside the temp tree, and a failing-by-default import-graph test plus lint rule for `os.homedir()` and `process.env.HOME` outside `paths.ts`. The fixture root is injected as `HARNSPACE_HOME` ([ADR-0007](../adr/0007-fixture-home-is-harnspace-home.md)). | 1 day  |
| **S4 Demo-environment census**  | R4, R6  | A read-only dump of every agent directory present on this Mac compared line by line with the research document, Claude Code and Cursor installed, and a decision: three real agents, two real plus fixtures, or fixture-only.                                                                                                                       | 1 day  |
| **S5 Kill harness**             | R5      | A fixture write frozen at each of the six journal states through `HARNSPACE_ABORT_AT`, `kill -9` in a child process, next-launch recovery asserted, plus rename-onto-non-empty and `ENOSPC`.                                                                                                                                                        | 2 days |

Order: **S1 and S3 first** — they are M0's harness, not a phase. **S2 and S4** before M1 lands. **S5's harness stub in M1**, its assertions in M3. Spike time totals about four days, spread across milestones rather than reserved up front.

A spike's verdict is one line in this register plus its evidence in the branch that carries it. A spike that finds a problem does not silently change the design: it triggers the stop rule, and the ADR follows.

## The sequence

Each milestone names what it is for, what it needs first, what is demoable, which criteria it proves, which test list it writes, and the gate that lets the next one start.

### M0 — Skeleton, packaged (S)

**Goal.** One vertical slice through every boundary, small enough to throw away: `app://` and the CSP, the sender guard, one channel (`app:state`) parsed strictly in main and again in the renderer, the preload bridge, SQLite with a shipped migration, the log sink, one route, and a packaged build.

**Inputs.** S1, S3. Nothing designed.

**Work.** pnpm workspace and electron-vite config; Vue, Router, Pinia, Tailwind 4 and shadcn-vue on the pinned Chromium target; `protocol.handle` plus the security policy; `paths.ts` as the only module that reads the home root; the channel registry, envelope and both schemas; the migration ledger, launch sequence and quarantine; the log file, envelope and session marker; `electron-builder` with `extraResources`, unpacked native module and `npmRebuild: false`.

**Demo.**

1. `pnpm build:dir`, open the packaged app: version and five zero counts read through the bridge.
2. Quit, delete `~/Library/Application Support/Harnspace/index.sqlite`, relaunch: recreated, same screen.
3. Quit, read `~/Library/Logs/Harnspace/main.log`: session marker and one event, no stack.
4. `pnpm test:e2e`: the first paint carries state.
5. Break it: request an unknown `app://` path that is not a route — one NotFound screen, no redirect, no stack on screen.

**Criteria proved.** Offline (the policy is the proof), Launch (shell only).

**Tests written.** `ipc.md` 1–6, 9 and 10; `renderer-host.md` 1–2; `diagnostics.md` round-trip, paths and sink isolation.

**Gate.** A packaged build boots, migrates and logs on a machine with no dev server; the `HOME` ban is mechanical; S1's verdict is in the register.

### M1 — Scan (L)

**Goal.** Five descriptors and their read codecs, the pure scan, the importer and the pushed state: real counts, real statuses, real attention list.

**Inputs.** S2 and S4's verdicts. Design pre-work: a static mock for the Dashboard and the Agents section.

**Work.** Descriptors and sources for all five agents; skill, plugin and MCP read codecs; the fixture corpus; attribution, precedence, shadowing, status and drift against the baseline; caps and cancellation; the importer with its generation guard and the disposable row; `AppState` assembly and push; the progress stream; Dashboard counts, availability and attention; Agents with resolved paths and Reveal.

**Demo.**

1. `pnpm dev`: the three available agents contribute counts; the two absent ones are listed with their resolved paths and zeroes.
2. Deselect an agent in `Settings → Agents`: counts drop without a restart; re-enable: they return.
3. `pnpm test:fixture`: discovery, adapters and data suites green against the fixture home.
4. Cancel a scan mid-run: nothing partial appears, and the log records the cancel.
5. Break it: make a fixture source unreadable — `kind-unavailable` for that kind only, with Reveal in Finder.

**Criteria proved.** Scan (in-app), Index, Selection (scan side).

**Tests written.** `discovery.md` (8), `adapters.md` (5), `data.md` index, migration, skew and quarantine rows; `ipc.md` 8; S5's harness stub.

**Gate.** Counts on the real home match a hand count; deleting the database degrades to Detected and loses nothing else.

### M2 — Read-only UI (M)

**Goal.** The three read surfaces: Skills, Plugins, MCP Servers.

**Inputs.** Design pre-work: the MCP view; the Plugins split is #79's agreement.

**Work.** Skills split view — list row with the Skill status chip, filter, detail with frontmatter, files, Installations and their captions; the Broken notice; Plugins split view — list with search and agent facets, detail with bundle contents, details and a manifest preview, plus the bounded bundle walk; the MCP table keyed by trimmed name, the drill-down snippet, masking and Copy as JSON; the attention list reaching Broken and Drifted Installations and invalid entries.

**Demo.**

1. Type three letters in the Skills filter: the list narrows per keystroke; open a skill: statuses per agent, files, frontmatter.
2. A malformed `SKILL.md` in the fixture: Broken in the row, in attention, and a notice in the detail.
3. Plugins: a bundle's contents, last-modified time and manifest in the detail; search and an agent facet narrow the list.
4. MCP: a server two agents run is one row with two presences and their transports; the snippet is masked and Copy as JSON carries the badge.
5. Break it: an entry the agent would silently skip shows `unknown` transport and reaches attention as Broken.

**Criteria proved.** Filter, States (partial).

**Tests written.** `mcp.md` (13), the browse half of `skills-ux.md`'s interaction list, the browse half of `plugins-ux.md`'s interaction list, `diagnostics.md` scrub.

**Gate.** Workflows 2 and 5 complete on the real home; no literal secret appears in the store, the clipboard or the log.

### M3 — The write pipeline, one agent (M)

**Goal.** Every write mechanic, headless: OpenCode installs and removes, with nothing on screen but a dev harness.

**Inputs.** S5's assertions. No design work: no UI depends on this milestone.

**Work.** `WritePlan` and its conflicts and warnings, including `source-parent-absent`; free-space check; backup capture with byte, mode and symlink fidelity; sibling staging; the hash re-check; the rename; verification and rollback; the journal and its recovery table, including the roll-forward from `verified`; the managed record writes in the same transaction; the abort hook.

**Demo.**

1. `pnpm write:install --agent opencode --from <dir>`: target appears, backup listed, journal `committed`, record written.
2. `pnpm write:remove`: target gone, backup retained, record gone, stage swept.
3. `HARNSPACE_ABORT_AT=swap` then `kill -9`, relaunch: the old tree or the new one, never both, and the journal terminal.
4. Repeat 3 at all six states — the outcome table matches `write-path.md`'s recovery table row for row.
5. With `~/.config/opencode/skills` absent: the plan warns `source-parent-absent`, install creates the directory, and the preview would have said so.
6. `ENOSPC` and rename-onto-a-non-empty-directory fixture tests green.

**Criteria proved.** Writes.

**Tests written.** `write-path.md` kill matrix, source-modification, rename, verification-rollback, `ENOSPC`, staging-invisibility and concurrency rows; `backup-format.md`'s three verification levels; the journal half of `data.md`; `diagnostics.md` unclean shutdown.

**Gate.** Six kill points recover deterministically; no preview UI exists yet, which is deliberate — the mechanics are proven before anything invites a user to rely on them. The `source-parent-absent` amendment to `write-path.md` and the `ipc.md` warning union lands here.

### M4 — Preview and the three writers (L)

**Goal.** The first milestone a non-developer can use: install and remove through a preview, into all three writable agents, neutral directory included.

**Inputs.** S4's verdict — Claude Code installed. `source-parent-absent` already amended.

**Work.** The preview sheet and its states; the `planId` handshake and expiry; the directory picker inside `previewInstall`; the write progress mapped to journal states; remove from an Installation row with its reader list and destructive confirm; the managed record, drift baseline and removal for Codex's shared source; Claude Code's adapter.

**Demo.**

1. `Install skill…` → choose the agent (no default) → choose a folder → preview with name, target, file count and status → confirm → the sheet's steps → Managed.
2. Install the same skill for Codex: one directory yields Managed for Codex and Detected for the other three readers.
3. Remove the Codex-managed Installation: the preview names both other readers; confirm; paths gone, backup kept, their Detected rows gone.
4. Leave a preview open for ten minutes, then execute: "This preview expired", and the button re-previews.
5. Install a skill whose name already exists in the target: blocked, with only Cancel and Reveal.

**Criteria proved.** Round-trip (provisional, three agents).

**Tests written.** The install and remove halves of `skills-ux.md`'s interaction list; `ipc.md` 7.

**Gate.** Three real agents accept an install and survive a remove; the neutral-directory preview is honest about what it deletes.

### M5 — Restore, drift, Setup, Settings (M)

**Goal.** The promises around the write path: you can undo what the app did, see what changed since, and start over.

**Inputs.** Design pre-work: About and the Copy diagnostics placement.

**Work.** The backups list, restore preview, delete and retention with its two exemptions; drift surfacing and the restore that returns an Installation to Managed; reset index; the selection UI; theme; the four-step Setup with Skip on every step; About, version and Run setup again; Copy diagnostics.

**Demo.**

1. Delete the database, launch: Setup, skip every step, and land on the same scanned Dashboard as finishing it.
2. Edit a managed skill's file, relaunch: Drifted in attention; restore from `Settings → Backups`: Managed again, and the restore itself is in the list.
3. `Reset index`: statuses preserved. Delete the database: everything Detected.
4. Theme changes immediately and survives a relaunch.
5. About → Copy diagnostics: header, state, scan summary, journal rows, last 500 lines — with no literal `env` value anywhere in the pasted text.

**Criteria proved.** First run, Selection (UI), States.

**Tests written.** The restore, symlinked-remove and pruning rows of `write-path.md`; `backup-format.md` unknown-version handling; the manifest half of `data.md`; `diagnostics.md` snapshot; the empty and error states of both sections.

**Gate.** Workflows 1, 6 and 7 complete; a drifted Installation returns to Managed through a restore, and a backup taken before a remove rebuilds the original record.

### M6 — Hardening and the release gate (M)

**Goal.** The acceptance criteria measured on a packaged build against the real home, and the manual round-trip executed rather than described.

**Inputs.** Everything above. Copy and tone sweep.

**Work.** Performance instrumentation on the packaged app; the scan re-measured on the real home; the offline assertion; the round-trip checklist with exact commands ([`round-trip.md`](round-trip.md): Claude Code, Codex and OpenCode were exercised through install → agent confirmation → remove → restore; Cursor's read path was verified through its own Customize list, including a temporary `~/.cursor/mcp.json` entry, on 2026-12-02; and the in-app writable run was re-walked through the UI at `76f9762` and again on the 1.0.0 build at `7c20e16`); keyboard reach over the core paths; an empty-and-error-state sweep per section; the format re-check for all five agents; log rotation and suppression tests.

**Demo.**

1. Packaged build, real home: cold start ≤5s, warm ≤2s, scan ≤3s, filter under 100ms — numbers recorded in this register, not impressions.
2. `pnpm test`, `pnpm lint`, `pnpm typecheck` green.
3. A whole session with no outbound connection from the app observed.
4. The round-trip checklist, per agent: install, confirm the real agent sees it with the exact command, remove, restore. Claude Code, Codex and OpenCode pass; Cursor's read path is verified by its own Customize list, and its write path remains absent by design.
5. Keyboard-only pass over the seven workflows; every section's empty and error state seen.
6. `Settings → Reset index` on the packaged build: same Installations, statuses and settings, only rebuild time lost. Deleting the whole SQLite file is the lossy last resort — it also takes settings and Managed status — and the app only ever moves a file aside and names it.

**Criteria proved.** Launch, Scan, Filter, Round-trip, Keyboard, States (final), Tests (final).

**Tests written.** `renderer-host.md` packaged load; `diagnostics.md` rotation and suppression; whatever the sweeps found missing.

**Gate.** Every criterion in `scope.md` either passes with a number or has an open issue naming the gap. The MVP is not "done"; it is "usable", with its deviations written down.

**Numbers.** [`criteria-sweep.md`](criteria-sweep.md), measured on the packaged 1.0.0 build against the real home on 2026-12-02 (`scripts/sweep.mjs`, `pnpm sweep`): cold start p50 546.5 ms / max 731.5 ms over 5 launches, warm p50 587.1 ms / max 692.5 ms over 10, scan 59–98 ms over 15 launches (1,046 files, 20 sources, 270 installations, 26 shadowed), 5,000-file scan 152 ms, a cancelled scan discarded 3 of 3 times and settled within 130 ms, longest animation-frame gap during a rescan 22.7 ms, filter DOM update max 2.4 ms real / 13.2 ms at 1,000 skills (paint 6.8 / 60.3 ms), Reset index 110.2 ms with 270 installations, their statuses and the settings unchanged, and no outbound connection from the app in a session over all nine routes (Check for Updates… was not chosen). Two earlier misses remain closed — **#66** (Skills has no navigation entry point, so the keyboard criterion fails at its first step, since fixed by `29ca5a7`) and **#68** (the Dashboard has no unreadable-kind error state, since added by `4c895c0`) — and **#67** amended the Index criterion to name `Reset index` rather than the file, with deleting the file recorded as the lossy last resort. **#135** re-measured and amended the First run criterion: a zero-agent machine's Dashboard names the absence with `—` and `Settings → Agents` rather than asserting zeroes.

## Acceptance criteria × milestone

| Criterion (`scope.md`) | First proved | Release gate | Note                                                                                                 |
| ---------------------- | ------------ | ------------ | ---------------------------------------------------------------------------------------------------- |
| Launch                 | M0 (shell)   | M6           | Packaged, real home; numbers above. 30 s first run in M5                                             |
| Scan                   | M1           | M6           | Real home, 5,000-file fixture, cancellation and UI block; numbers above                              |
| Filter                 | M2           | M6           | Per keystroke, real and 1,000 skills; numbers above                                                  |
| Writes                 | M3           | M4, M6       | Mechanics before UI; the pipeline is the never-cut core                                              |
| Index                  | M1           | M6           | `Settings → Reset index` loses rebuild time only; file deletion is the lossy last resort             |
| Offline                | M0           | M6           | The CSP and the absent updater are the policy; one session confirms it                               |
| Round-trip             | M4           | M6           | Three writable agents; Cursor read path verified; UI walk at `76f9762`, Playwright walk at `7c20e16` |
| First run              | M5           | M6           | Skip on every step converges; zero agents lands on the no-agents Dashboard (#135)                    |
| Selection              | M1, M5       | M6           | Scan behaviour then the Settings surface                                                             |
| Keyboard               | M6           | M6           | Core paths only; Skills reachable through the sidebar since #66                                      |
| States                 | M2, M5       | M6           | Every section swept; Dashboard error state added in #68                                              |
| Tests                  | continuous   | M6           | Assignment below                                                                                     |

## When the tests are written

| Document           | Written at                                                                                                           |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `ipc.md`           | 1–6, 9, 10 in M0; 8 in M1; 7 in M4                                                                                   |
| `renderer-host.md` | 1–2 in M0, with plugin names joining the round-trip in M2; 3 in M6                                                   |
| `discovery.md`     | M1, all                                                                                                              |
| `adapters.md`      | M1, all                                                                                                              |
| `data.md`          | Import, generation, migration, skew and quarantine in M1; journal and record atomicity in M3; manifest listing in M5 |
| `mcp.md`           | M2, all                                                                                                              |
| `write-path.md`    | Kill matrix, concurrency, staging and symlinked remove in M3; restore and pruning in M5                              |
| `backup-format.md` | Three verification levels in M3; unknown `formatVersion` in M5                                                       |
| `diagnostics.md`   | Round-trip, paths, sink in M0; scrub in M2; unclean shutdown in M3; snapshot in M5; rotation and suppression in M6   |
| `skills-ux.md`     | Browse, filter, status and detail in M2; install, preview and remove in M4                                           |
| `plugins-ux.md`    | Browse, filter, detail, states and the Dashboard link in M2                                                          |

## Cut order and what defeats the plan

If a spike returns bad, the first answer is a stop rule; the second is a cut. In order, first to go:

1. **Plugins inventory** — R8. Read-only inventory is the least load-bearing read surface.
2. **The MCP unified view** — R6. Its value is comparison; the agents' own files still hold the truth.
3. **Copilot** — R4, R6. A read-only agent with a deprecated format.
4. **Cursor** — R4, R6. The same; installed on 2026-11-20. Its read path is proven; only its write path remains absent by design.
5. **Drift and managed records** — R5, R7. The app degrades to Detected-everywhere and a backup you can restore by hand.
6. **Multi-agent write** — R7. One writable agent keeps preview, backup, atomic write and verify intact.

**Never cut:** preview → backup → atomic write → verify, the disposable index, offline. Those three are the product's claim; without them the remaining features are a file browser.

**The plan is defeated** when a T1 stop rule fires, every applicable cut is already taken, and the remainder no longer completes the seven workflows of `scope.md`. That is not a reason to press on: it reopens the map with the measured evidence, and the next plan starts from what the spikes proved.

## Resolved questions

Resolved at 1.0.0 (2026-12-03):

- **The `servers` source.** Copilot's VS Code `servers` format is a second MCP source with its own slice, not an architectural assumption. When upstream removes it (expected February 2027), delete that source and its fixtures; nothing in `mcp.md`'s normalisation or the descriptor model changes, so no follow-up issue or ADR is needed. R10's re-check decides only whether the file still exists.
- **Screens no ticket owns.** Dashboard composition, the MCP view's columns and About were built from the throwaway mocks inside M1, M2 and M5 and are now pinned by `dashboard-ux.md`, `mcp-ux.md`, their view tests and the packaged end-to-end run, so a later reader has more than a conversation to rely on.
- **The plan creates no implementation tickets.** The work was tracked in the #128 sub-issues (#129–#140), not in this document; where that tracker disagreed with a boundary here, the tracker won and this document follows.
