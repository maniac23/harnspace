# MVP scope

See every skill, plugin and MCP server across five agents on this Mac; install or remove a skill in three of them through a preview and a backup you can restore; never be surprised by what changed without your knowledge.

Vocabulary is defined in [`GLOSSARY.md`](../../GLOSSARY.md); where each agent keeps its resources and in which format is in [`docs/research/agent-resource-formats.md`](../research/agent-resource-formats.md). This document decides _what ships_; it does not restate either.

## Agents and write capability

Discovery is wider than writing: all five agents are read, three accept writes.

| Agent              | Skills                                     | Plugins   | MCP servers |
| ------------------ | ------------------------------------------ | --------- | ----------- |
| Claude Code        | read + write (`~/.claude/skills`)          | read-only | read-only   |
| Codex              | read + write (`~/.agents/skills`)          | read-only | read-only   |
| OpenCode           | read + write (`~/.config/opencode/skills`) | read-only | read-only   |
| Cursor             | read-only                                  | read-only | read-only   |
| Copilot in VS Code | read-only                                  | read-only | read-only   |

- Scan scope is the user level only: the app reads nothing outside the home directory, and no project or repository directories are ever scanned.
- `~/.agents/skills` is Codex's own directory but is also read by Cursor, OpenCode and Copilot as a compatibility directory. After Harnspace installs there, one directory yields four Installations — Managed for Codex, Detected for Cursor, OpenCode and Copilot — so removing the Managed one deletes files the other three were reading. Which agents a neutral directory counts for is #4's decision; the MVP attributes it to every agent that loads it and says so in write previews.
- OpenCode plugins are JavaScript/TypeScript modules rather than bundles, so its plugin inventory is limited to name and location.

## Feature set

### Setup (first run)

Not a navigation section. Four steps, one minute, always skippable, re-runnable from `Settings → About`.

- **In**: disclosure step listing every folder that will be read, per agent, with full paths—before any of them is read—plus each agent's verification fact (an unverified adapter says what is unproven) and one sentence that a local log is kept at `~/Library/Logs/Harnspace` and nothing leaves the Mac ([`diagnostics.md`](../architecture/diagnostics.md)); agent selection (all available pre-checked, unavailable agents greyed with their resolved path); theme choice; initial scan with per-agent progress and cancel. Availability on the selection step comes from checking whether each agent's folder exists, which reads no file.
- **Out**: any OS permission dialog or Full Disk Access request; onboarding tours, tooltip sequences, sample data; skipping that produces a different end state than finishing; setup ever deleting the index or backups.
- Completion is recorded in app metadata. Selection is a persisted scan filter — deselected agents are never read, disappear from all counts, and reappear without a restart when re-enabled in `Settings → Agents`. Re-running Setup preserves a completed install's selection, including an agent whose folder is temporarily missing.

### Dashboard

- **In**: counts per kind; how many of the five agents are available; a "needs attention" list of Broken and Drifted Installations.
- **Out**: charts, activity feed, recent items, usage statistics, notifications.

### Skills

- **In**: split view — a filterable list of skills and a detail pane with frontmatter, description, file list, and every agent's Installation with its status; filter is case-insensitive substring over name and description, in memory; install from a local directory into one writable agent; remove any Installation, Managed or Detected; Reveal in Finder.
- **Out**: installing from a git URL; marketplace or registry browsing; installing into several agents in one action; overwriting an existing skill; FTS, ranked or global search; editing a skill's files in the app; renaming.

Composition, the install and remove flows, the palette and the states this section must have are [`skills-ux.md`](skills-ux.md).

### Plugins

- **In**: read-only split view — a flat list of plugin bundles in agent registry order, searchable over name and description, with an agent facet; a detail pane with the manifest's name, version and description, what the bundle contains, its source and path, when it last changed, a manifest preview, and Reveal in Finder.
- **Out**: enable/disable; installing, removing or editing a plugin; marketplace browsing; sorting; a file-level contents list; the manifest's raw bytes; any write.

Composition, the row and detail, the states this section must have and the facts the scan adds for it are [`plugins-ux.md`](plugins-ux.md). OpenCode's modules remain a name and a location, because they are JavaScript/TypeScript modules rather than bundles.

### MCP Servers

- **In**: a cross-agent view keyed by trimmed, case-insensitive name — exact matches collapse into one row with per-agent presence and transport; unmatched entries stand alone; read-only per-agent snippet in a drill-down; copy as JSON. No server identity is persisted.
- **Out**: connection testing; spawning servers; any config write; fuzzy or endpoint-based deduplication; secrets handling; field-level difference highlighting.

### Agents

- **In**: the five agents, available or not, resolved paths, resource counts per kind, per-agent verification (verified or what is unproven), a skills/plugins/MCP capability matrix, Reveal in Finder.
- **Out**: enabling/disabling here (that is `Settings → Agents`); editing paths; installing or updating the agents themselves.

### Settings

- **In**: theme (light, dark, system); rescan; backups; agents (selection); reset index; about and version, including "Run setup again".
- **Out**: everything else — no export/import, no custom paths, no retention editing beyond the fixed cap, no diagnostics screen or diagnostics settings; `Settings → About` has Copy diagnostics ([`diagnostics.md`](../architecture/diagnostics.md)).

## Workflows

Each workflow names what is true when it starts and what is true when it ends.

### 1. First run

**Start**: app launched for the first time, no index.
**Steps**: Welcome and disclosure (nothing read yet) → agents (folder availability known, available agents pre-checked) → theme → first scan with progress (the first read) → Dashboard.
**End**: the Dashboard shows real counts; the selection and theme are remembered; no write has occurred anywhere.

### 2. Find a skill

**Start**: app open, a scan completed.
**Steps**: open Skills → filter by typing → open a skill → read its frontmatter, files and per-agent Installations with statuses.
**End**: the user knows which agents have the skill, whether each copy is Managed, Detected, Drifted or Broken, and where it lives. Nothing on disk changed.

### 3. Install a skill into one agent

**Start**: a local directory containing a `SKILL.md`; the target agent is writable.
**Steps**: `Install skill…` → pick the directory → preview (name, target path, file count, target status) → confirm → backup → atomic write → verify by re-reading and hashing → Installation appears as Managed.
**End**: one new Managed Installation in one agent's directory, one Backup in Settings, and the skill list updated. If a skill of that name already exists in the target, the preview blocks and the only actions are cancel or Reveal in Finder — there is no overwrite path.

**Variant**: from an existing Installation, `Install to another agent` copies from that Installation's directory (not from the recorded Origin, which may be gone), with its own preview, backup and write.

### 4. Remove a skill

**Start**: an Installation exists, Managed or Detected.
**Steps**: `Remove` → preview listing every path to be deleted, whether Harnspace created it, and which other agents also read those paths → backup → explicit confirm → delete → verify absence.
**End**: paths gone, Backup retained in Settings, affected skill shows one fewer Installation. A Detected Installation is removable on the same terms; the Backup is what makes deleting files the app did not create acceptable.

### 5. Compare MCP servers across agents

**Start**: a scan completed.
**Steps**: open MCP Servers → read the name-keyed rows and per-agent presence → open a row → read each agent's snippet → optionally `Copy as JSON`.
**End**: the user knows which agents run a given server and how each one configures it. Nothing on disk changed, nothing persisted.

### 6. Restore a backup

**Start**: a Backup exists, and an Installation is Drifted, Broken or missing.
**Steps**: `Settings → Backups` → pick a Backup → preview every path that will be replaced → confirm → back up the current state first → atomic write → verify → affected Installation returns to Managed.
**End**: the previous content is back, the restore itself is reversible through the Backup it created, and paths that had disappeared are recreated. Backups cap at 20, oldest pruned with the pruned count shown; Delete is permanent and confirmed.

### 7. Change theme

**Start**: app open.
**Steps**: `Settings` → choose light, dark or system.
**End**: the interface changes immediately, the choice survives relaunch, and nothing else is affected.

## Acceptance criteria

**Usable MVP** means all seven workflows complete, with every criterion below true.

- **Launch**: cold start to an interactive Dashboard with real counts in ≤ 2s with a warm index, ≤ 5s cold while scanning. From the second launch onward. First run reaches a Dashboard in ≤ 30s or as soon as the scan completes.
- **Scan**: 5,000 files across all agents in ≤ 3s, cancellable, UI never blocked for more than 100ms.
- **Filter**: results update per keystroke in < 100ms.
- **Writes**: every write goes preview → backup → atomic → verify. `kill -9` mid-write leaves either the old state or the new state, never a half-written directory, and the Backup is restorable.
- **Index**: `Settings → Reset index` clears only the derived row — the next launch rescans and shows the same Installations, statuses and settings, and nothing on disk is deleted. Deleting the SQLite file is the lossy last resort: it also takes settings and Managed status. The app never deletes the file itself; when it cannot read one, it moves it aside, names the path and says that Managed installations become Detected.
- **Offline**: the app makes no network request of its own — no telemetry, no update check, no remote assets. Its one outbound action is handing the releases URL to the default browser, when the person asks.
- **Round-trip**: one skill installed into each of the three writable agents, confirmed visible to the real agent, then removed and restored from a Backup. This is a manual release checklist with exact commands, not an automated test.
- **First run**: no source file is read before the disclosure step is shown; the selection step knows availability before any scan result exists, and an unavailable agent starts unchecked and cannot be checked; every step is keyboard-reachable, Skip is present on every step and converges on the same state as finishing, a machine with zero agents still lands on a usable Dashboard that names the absence and offers Settings → Agents instead of asserting zeroes it never read, and no OS permission dialog is required — unreadable paths degrade to a per-agent error state with Reveal in Finder.
- **Selection**: a deselected agent is never read, contributes nothing to any count, and reappears without a restart when re-enabled.
- **Keyboard**: core paths reachable without a mouse; no exhaustive accessibility audit in the MVP.
- **States**: every section defines an empty state and an error state.
- **Tests**: unit and integration tests cover discovery precedence, codecs, the write pipeline and drift detection; E2E and integration tests run against a fixture tree with `HOME` overridden, so no test can write into a real agent directory.

## Deferred

Post-MVP, with the ticket that inherits the decision. Deliberately absent: everything in the map's Out of scope.

| Deferred                                                                                               | Why now                                                                                        | Inherits                             |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------ |
| Installing from a git URL (ref, subdirectory, private auth)                                            | Offline is an acceptance criterion; mechanics are unresolved                                   | #3, #5                               |
| Overwrite, merge or rename on an install conflict                                                      | Conflict resolution is undecided; blocking is the only safe default                            | #4                                   |
| Attributing a neutral directory to the agents that load it                                             | MVP attributes to every reader                                                                 | #4                                   |
| Update and reinstall for a Managed Installation, and drift-plus-update                                 | Undecided semantics                                                                            | #4, #5                               |
| File-level safety inside a written skill: symlinks, executable bits, nested `.git`, large assets       | Undecided                                                                                      | #5                                   |
| Project-scope scanning and a project concept                                                           | A second product surface                                                                       | —                                    |
| Multi-target install in one action                                                                     | Deferred to v2 by decision                                                                     | —                                    |
| FTS, ranked or cross-kind search                                                                       | In-memory filtering over tens of items is enough                                               | —                                    |
| Writing plugin manifests or MCP configuration                                                          | Read-only inventory is the MVP                                                                 | —                                    |
| Settings export, import and custom paths                                                               | Not needed to be usable                                                                        | [`data.md`](../architecture/data.md) |
| Field-level difference highlighting in the MCP view                                                    | Masked values and no server identity make "same" and "different" claims the app cannot support | [`mcp.md`](../architecture/mcp.md)   |
| Reading MCP enablement from adjacent files: Claude Code's per-project lists, Copilot's `settings.json` | Per-project state in a home-scope view                                                         | [`mcp.md`](../architecture/mcp.md)   |
| Accessibility audit, global shortcuts                                                                  | Post-MVP polish                                                                                | #9                                   |
