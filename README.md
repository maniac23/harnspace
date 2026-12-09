# Harnspace

![The Harnspace app icon and name beside a glass window listing Skills, MCP Servers, Plugins and Agents.](docs/social/harnspace-cover.png)

**See every skill, plugin and MCP server across the coding agents on your Mac — and never be surprised by a write.**

Three guarantees never get cut: preview → backup → atomic write → verify, the disposable index, and offline. They are the product's claim; without them the rest is a file browser. ([plan](docs/product/plan.md))

- **Preview → backup → atomic write → verify.** Every write shows its exact plan first, backs up the affected tree, commits with a rename, and reads the result back. A failure undoes the write. ([write path](docs/architecture/write-path.md))
- **The disposable index.** The derived scan result is disposable: `Settings → Reset index` loses only rebuild time; the next launch rescans to the same installations, statuses and settings. The SQLite file itself is not disposable — deleting it is the lossy last resort, because it also takes settings and Managed status. ([data](docs/architecture/data.md))
- **Offline.** The app makes no network request of its own — no telemetry, no update check, no remote assets. Its one outbound action is handing the releases URL to your browser when you ask. ([criteria](docs/product/criteria-sweep.md#results))

## What it does

Harnspace is the inventory of skills, plugins and MCP servers across the coding agents on one Mac. One window shows what each agent has, where it lives, and whether the copy is Managed, Detected, Drifted or Broken. ([scope](docs/product/scope.md))

- It reads **Claude Code, Codex, OpenCode, Cursor and Copilot in VS Code**.
- It writes **skills** in the three agents that accept writes: install a local directory into one writable agent, or remove an installation. Every write is previewed, backed up and verified.
- **Plugins and MCP servers are read-only.** MCP entries are grouped by name across agents — a label, not an identity; a drill-down shows each agent's snippet and can copy it as JSON.
- Scanning is **user-level only**. No project or repository directory is ever read. ([discovery](docs/architecture/discovery.md), [adapters](docs/architecture/adapters.md))

### Dashboard

![The Dashboard shows counts for skills, plugins and MCP servers, plus a needs-attention list of Broken installations.](docs/screenshots/dashboard.png)

### Skills

![The Skills split view lists three skills with their status — changelog Broken, deploy and review Detected — and no skill selected.](docs/screenshots/skills.png)

### Backups

![The Backups list shows two Claude Code backups of the skill staging, one from a remove and one from an install, each with Restore, Reveal and Delete.](docs/screenshots/backups.png)

## The five write principles

These are [`write-path.md`](docs/architecture/write-path.md)'s five principles, in its words.

1. **Plan, then execute the plan.** The thing shown in the preview is the thing executed. Execution never re-derives an operation.
2. **Back up before the rename commits.** A failed backup aborts the write with the target untouched; staging is a sibling, never the target.
3. **`rename` is the commit point for files.** A journal entry is the commit point for knowledge.
4. **Verify what was written** by reading it back; a mismatch undoes the write automatically.
5. **A crash leaves the old state or the new state.** Never a half-written directory, never an orphaned record.

**The `kill -9` evidence.** [`test/integration/write-kill-harness.test.ts`](test/integration/write-kill-harness.test.ts) runs the write in a child process, names the journal state at which to abort, and sends `SIGKILL`. It asserts the disk twice: as the kill left it, then after launch recovery. [`write-path.md`](docs/architecture/write-path.md#tests-this-path-implies) records the result: `kill -9` simulated at every journal state leaves either the old tree or the verified new tree, and the next launch reconciles to one of them. Remove has the same property for a flat skill: the original file or its absence, never a partial one ([write path](docs/architecture/write-path.md#sequences)).

## Measured on the packaged build

Measured 2026-12-02 on the packaged 1.0.0 app (`pnpm build:dir`). Launch, real-home scan and filter, offline and index rows are from the real home; the 5,000-file, cancellation, UI-block, 1,000-skill and state rows use fixture homes. Every number links to the measured results in [`criteria-sweep.md`](docs/product/criteria-sweep.md#results), the manual release harness that took it.

| Criterion             | Budget                                     | Measured                                                                                                                    |
| --------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Launch, cold          | ≤ 5 s                                      | [460.4–731.5 ms, p50 546.5 ms](docs/product/criteria-sweep.md#results)                                                      |
| Launch, warm          | ≤ 2 s                                      | [549.6–692.5 ms, p50 587.1 ms](docs/product/criteria-sweep.md#results)                                                      |
| Scan, real home       | ≤ 3 s                                      | [59–98 ms, p50 63 ms; 1,046 files from 20 sources](docs/product/criteria-sweep.md#results)                                  |
| Scan, 5,000 files     | ≤ 3 s                                      | [152 ms; 1,000 installations](docs/product/criteria-sweep.md#results)                                                       |
| Scan cancellation     | a cancelled pass discards                  | [3 of 3 discarded; settled in 99.9–129.7 ms](docs/product/criteria-sweep.md#results)                                        |
| Scan, UI block        | ≤ 100 ms                                   | [longest frame gap 22.7 ms](docs/product/criteria-sweep.md#results)                                                         |
| Filter, real home     | < 100 ms per keystroke                     | [DOM 2.4 ms, paint 6.8 ms](docs/product/criteria-sweep.md#results)                                                          |
| Filter, 1,000 skills  | < 100 ms per keystroke                     | [DOM 13.2 ms, paint 60.3 ms](docs/product/criteria-sweep.md#results)                                                        |
| Offline, full session | no outbound connection from the app itself | [0 outbound sockets across 9 routes; 40 `lsof` samples, the 4 sockets all loopback](docs/product/criteria-sweep.md#results) |
| Keyboard, core paths  | reachable without a mouse                  | [pass](docs/product/criteria-sweep.md#results)                                                                              |
| States                | every section's empty and error state seen | [pass](docs/product/criteria-sweep.md#results)                                                                              |
| Index, `Reset index`  | loses nothing but rebuild time             | [110.2 ms; 270 installations before and after](docs/product/criteria-sweep.md#results)                                      |
| Index, delete file    | same installations, as Detected            | [270 return as Detected after Setup; settings go with the file](docs/product/criteria-sweep.md#results)                     |

The sweep is a macOS release harness, not part of `pnpm check`. Reproduce it with `pnpm sweep`.

## Round-trip status

A pass means install → the agent's own command confirms it → remove → absent → restore → confirmation, on the packaged 1.0.0 build, against the real agents. Measured 2026-12-02; the full checklist and commands are in [`round-trip.md`](docs/product/round-trip.md).

| Agent                    | Access       | Write round-trip                                                                                | Read path                                            |
| ------------------------ | ------------ | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Claude Code 2.1.331      | read + write | [Passed](docs/product/round-trip.md#claude-code-21331)                                          | agent's own command confirms the install and removal |
| Codex 0.171.0-alpha.13.2 | read + write | [Passed](docs/product/round-trip.md#codex-01710-alpha132)                                       | agent's own command confirms the install and removal |
| OpenCode 2.4.3           | read + write | [Passed](docs/product/round-trip.md#opencode-243)                                               | agent's own command confirms the install and removal |
| Cursor 3.32.25           | read-only    | **Unverified** — the adapter exposes no install, remove or restore, so there is no write to run | verified in Cursor's own Customize list              |

Cursor's write round-trip is unverified, not failed. Its read path was verified through Cursor's own GUI, and its adapter is read-only by design. ([evidence](docs/product/round-trip.md#cursor-read-path-verified))

Copilot in VS Code is read-only and outside this gate; the table covers the four agents the checklist covers. ([round-trip](docs/product/round-trip.md))

## Install

Harnspace 1.0 is an **arm64-only DMG with no Apple Developer ID signature**. It is not notarised, so macOS refuses the first launch. That is the expected step, not a warning about one particular download.

1. Download `Harnspace-1.0.0-arm64.dmg` and its published `.sha256` from [Releases](https://github.com/maniac23/harnspace/releases/latest), then check the DMG against that digest:

   ```sh
   shasum -a 256 ~/Downloads/Harnspace-1.0.0-arm64.dmg
   ```

2. Open the DMG and drag Harnspace to Applications.
3. Launch Harnspace. macOS refuses with "Apple could not verify “Harnspace” is free of malware".
4. Open **System Settings → Privacy & Security**, scroll to Security, click **Open Anyway**, authenticate, and confirm **Open**.

The step is needed once per downloaded copy, not once per launch. The build is arm64 only. The trust path is the public source and the published digest; the app makes no network request of its own. See [ADR-0018](docs/adr/0018-ship-1-0-unsigned.md).

## Build from source

```sh
pnpm install
pnpm check
pnpm dev
```

`pnpm check` is the whole bar: format, lint, typecheck, unit and integration tests, and packaged end-to-end tests. The sweep above is separate because it drives a packaged app against a real home. ([contributing](CONTRIBUTING.md))

## Project

- Architecture: [`docs/architecture`](docs/architecture) — [write path](docs/architecture/write-path.md), [discovery](docs/architecture/discovery.md), [adapters](docs/architecture/adapters.md), [data](docs/architecture/data.md), [diagnostics](docs/architecture/diagnostics.md), [IPC](docs/architecture/ipc.md), [MCP](docs/architecture/mcp.md), [renderer host](docs/architecture/renderer-host.md)
- Product evidence: [criteria sweep](docs/product/criteria-sweep.md), [round-trip](docs/product/round-trip.md), [release 1.0.0](docs/product/release-1.0.0.md), [scope](docs/product/scope.md)
- Decisions: [ADRs](docs/adr/README.md)
- Vocabulary: [GLOSSARY.md](GLOSSARY.md)

Harnspace is [MIT licensed](LICENSE). Bug reports go to [GitHub Issues](https://github.com/maniac23/harnspace/issues); include the diagnostics copied from **Settings → About → Copy diagnostics** ([what it contains](docs/architecture/diagnostics.md#copy-diagnostics)). Inbound contributions are outbound under the same licence; see [CONTRIBUTING.md](CONTRIBUTING.md).
