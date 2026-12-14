# Skills: the split view and the install flow

How the Skills section is composed, what one row says, how the four statuses read, what the detail pane shows, and what happens between clicking `Install skill…` and a new Managed Installation appearing. The prototype this document was agreed through is [`docs/prototypes/screens/skills`](../prototypes/screens/skills/index.html), served by `pnpm prototypes`.

Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md); the statuses and their precedence are [`discovery.md`](../architecture/discovery.md)'s; the plan a preview shows is [`write-path.md`](../architecture/write-path.md)'s; the bridge, the `planId` handshake and the error codes are [`ipc.md`](../architecture/ipc.md)'s; routes and their params are [`renderer-host.md`](../architecture/renderer-host.md)'s; every colour, type step, radius, elevation and duration is [`DESIGN.md`](../design/DESIGN.md)'s, with values in [`tokens.json`](../../src/tokens/tokens.json). The agent marks and their terms are [`icons.md`](../design/icons.md)'s.

## Scope

Owned here: the section's composition, the list header's search and status chips, the list row and its Skill status summary, the detail pane's sections (including the raw content preview), the install and remove flows including the preview sheet's states, the command palette, the keyboard model, and the states this section must have.

Owned elsewhere, and not restated:

| Concern                                                                                         | Owner                                                                                       |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Installation statuses, their precedence, shadowing, name normalisation, ordering within a scan  | [`discovery.md`](../architecture/discovery.md)                                              |
| `WritePlan` fields, conflicts, warnings, staging, backup, verification, rollback                | [`write-path.md`](../architecture/write-path.md)                                            |
| Preview handshake, `plan-stale`, the directory picker's placement, progress events, error codes | [`ipc.md`](../architecture/ipc.md)                                                          |
| Routes, the `:name` param, `?agent=&source=`, NotFound                                          | [`renderer-host.md`](../architecture/renderer-host.md)                                      |
| All values and the rules for using them                                                         | [`DESIGN.md`](../design/DESIGN.md), values in [`tokens.json`](../../src/tokens/tokens.json) |
| Empty and error copy and tone                                                                   | the map's Not yet specified                                                                 |
| Dashboard composition, including its attention list                                             | no ticket yet                                                                               |
| Icon set and agent marks                                                                        | `@lucide/vue`, and [`icons.md`](../design/icons.md)                                         |

Three things are already fixed and are not reopened here: the route is `/skills` with `/skills/:name` as a child route so the list stays mounted; the search text and status chip are in memory; nothing is persisted, including the selection and the scroll position.

## Composition

```
sidebar (280px) │ list (352px)                │ detail (fills)
                │ title · count · install      │
                │ search · status chips        │
                │ rows                         │
```

- **The split is the page, and the list column is the section header.** There is no page-header band above the split. The list column carries the title, the row count, the sentence under it, the search field, the status chips and the section's one primary action; the detail fills the rest. The list header does not scroll with the rows.
- **The list is a fixed width and the split does not resize.** The `list` size token (352px) is the width; the visual language forbids inventing one per view. A resizable divider is rejected: it would need a persisted width, and the only home for one is a new `app_meta` key for a preference this section does not have.
- **The list and the detail scroll independently.** The list header never scrolls away.
- **The source strip is the one thing above the split.** It is persistent, not a toast, because absence must not read as "you have none of these"; it qualifies both panes and is not a toolbar.
- **The list header is the drag region.** It is the Skills section's exception to [ADR 0014](../adr/0014-shell-chrome-rail-header-drag.md)'s "the page header is the drag region": the band is the list column's header, not a full-width bar. Controls inside it opt out of dragging.
- **When the sidebar is a rail, its restore control rides the list header beside the title.** The open sidebar keeps its hide control on its own top row; the restore control appears only while the sidebar is collapsed.
- **Selection is the route.** `/skills` with no selection shows a placeholder detail pane; the section never rewrites itself to `/skills/<first-skill>` on load, because a stale deep link and a deliberate choice would then look identical.
- **The detail stays mounted while either filter narrows the list.** Typing or choosing a chip never changes the route, and never blanks the pane the user is reading.
- **Row order is the normalised name, ascending, casefolded.** No sort control; one order means a row's position is not something to re-learn. Filtering preserves it.
- **The list is not paginated or virtualised in the MVP.** The scan's listing cap bounds the count; if a real home produces a list long enough to need virtualisation, that is a performance ticket, not a composition change.

## The list header

Top to bottom: the title `Skills`, the `N skills` count and `Install skill…`; the sentence `Manage skills across your coding agents.`; the search field; the status chips.

- **The count is the scan's row count.** It is the number of skills the list holds, not the number of installations; the detail's meta row counts installations. The old rule that the toolbar carried no count is superseded.
- **Freshness is said once, in the shell's sidebar footer.** `Scanned 2 minutes ago`, recomputed from `scan.completedAt`, in `text-subtle`. Every status on the screen is as of that scan, and the list header does not repeat it.
- **`Install skill…` is the section's one primary action** and is disabled when no writable agent is available or no agents are selected. It is visible in every state; the list header never disappears.
- **The list header never scrolls.** The rows scroll beneath it.

## The list row

A row is at least `size-row-list` tall and reads: a 32px glyph tile; the name in `base-medium`, the description in `text-muted` at `small` and truncated, stacked beneath it; the Skill status chip; and a chevron. The selected row takes the accent tint.

- **The description is what the search also searches**, so it belongs in the row; a row that matched on text it does not show would look arbitrary.
- **A skill with no description shows its name and nothing else.** No placeholder text, no dimmed dash: a missing description is a fact about the file, and `release-notes` is `Broken` for exactly that reason.
- **One chip per row, and it is a summary, not a fact.** It shows **Skill status** — the worst Installation status among the skill's non-shadowed Installations, ordered Broken > Drifted > Managed > Detected. A skill usually spans several agents, so the row cannot say "Managed" and mean it about every copy; the detail breaks it down, and the chip's own label is the honest summary.
- **Per-agent marks are rejected in the list.** Four marks per row read as decoration; the detail's header lists the agents, where there is room.
- **Long names truncate with an ellipsis and keep the chip.** Names are not ours to shorten; the detail always shows the whole name.

## How the four statuses read

| Status   | Text       | Treatment                                        | Shape            |
| -------- | ---------- | ------------------------------------------------ | ---------------- |
| Managed  | `Managed`  | `canvas` fill, `text-muted` ink                  | dot              |
| Detected | `Detected` | `status-ok-tint` fill, `status-ok` ink           | dot              |
| Drifted  | `Drifted`  | `status-drifted-tint` fill, `status-drifted` ink | warning triangle |
| Broken   | `Broken`   | `status-broken-tint` fill, `status-broken` ink   | warning triangle |

- **One chip, used in the list and on every Installation card.** The same chip carries the same label everywhere, so a row's summary and a card's Installation can be compared without translating. The detail header's chip is the same component carrying **Healthy** when the skill has nothing to fix.
- **The chip is a tinted pill.** This replaces the earlier neutral `StatusLabel` treatment for a skill status; `StatusLabel` remains for inline status text outside this screen, and the change is recorded in [`DESIGN.md`](../design/DESIGN.md).
- **Status is never colour alone.** Every chip carries its word; Managed and Detected add a dot, Drifted and Broken add the warning triangle.
- **The detail's health chip is not a fifth Installation status.** `Healthy` means the worst live status is Managed or Detected; `Drifted` and `Broken` are the same words as the row. It summarises the skill, not one copy.
- **A Shadowed Installation is not a fifth status.** It keeps its status, is excluded from the list and from counts, and is described on its card — see below.
- **Nothing displays an Installation status as "installed", "unmanaged" or "modified".** Those are the glossary's avoided terms.

## The search field and status chips

- **The search field sits in the list header**, full width, `size-control-xl` tall, `border-control` outline. `⌘F` focuses and selects it; `Esc` clears it and the status chip and leaves the field.
- **Semantics are `scope.md`'s:** case-insensitive substring over the name and the description, in memory, per keystroke. No FTS, no ranking, no fuzzy matching, no search across kinds.
- **The chips narrow by Skill status.** `All` (the default), `Managed`, `Detected`, `Issues`; `Issues` is Drifted plus Broken. Each chip carries a count of the rows that would remain after the text filter, so a chip never promises a row the query hid. `All` clears the status filter.
- **The two filters compose.** A row shows when it matches the text and the chip. Neither changes the route; if the selected skill stops matching, the detail keeps rendering it. Silently clearing a selection mid-keystroke loses the user's place and makes the pane blink.
- **Two no-match rows, both inside the list.** The text filter says `No skills match "<text>"` with `Clear the filter`; a chip with no rows says `No <status> skills.` with `Show all`. Neither is a hero empty state: the section is not empty, the query is.
- **The filter and the chips survive a rescan and a state change.** They are view state, so they live in the renderer and die with the window.

## The detail pane

Order, top to bottom:

1. **Header** — a 64px glyph tile, the name at `title-1`, the meta `Skill · <primary agent>` in `small`/`text-subtle`, the health chip, and the skill-level `⋯`. Then the description at `body`/`text-muted`, then a meta row: the agent marks and the `N installations` count.
   - **The agent marks list the agents with a live Installation**, deduplicated, in the scan's order. The real app uses the vendored trademarks in `src/renderer/src/assets/agents/` with their `-on-light`/`-on-dark` variants; the prototype stands in one Lucide glyph per agent. A mark is measured by its ink, never recoloured, and carries the agent's name in its accessible label and tooltip ([`icons.md`](../design/icons.md)).
   - **No file count and no primary path in the header.** The path belongs to each Installation below; the file facts are in Skill details and the preview.
2. **A Broken notice** when the skill has a `resource-broken` problem: the problem's message in a left-bordered `notice`, above the Installations. The status chip says something is wrong; this says what.
3. **Installations** — never truncated, never collapsed. One card per Installation: a terminal glyph tile, the agent name at `title-3`, the path in `mono`/`text-subtle`, a caption with a dot, the status chip, a Reveal icon button and a trailing `⋯`. A linked Installation shows its own path and, after an arrow, the target — `~/.claude/skills/pdf → ~/.agents/skills/pdf` — in `~/…` form inside the home root and absolute outside it. A link that resolves nowhere shows where it was meant to go.
4. **Skill details** — a two-column block: `Source` (`Local filesystem`), `Format` (`Markdown`), `Last modified` (the date the scan read), `Installed in` (`N agents`, the same live count as the header).
5. **Content preview** — an `Overview | SKILL.md` toggle and a raw monospaced block with line numbers. `Overview` shows the title line and the description; `SKILL.md` shows the frontmatter as text.

- **The content preview is raw, never rendered.** A Markdown renderer would be a new sanitiser for content the app does not trust, and a skill's body is written for an agent, not for this screen. The tab is view state and resets when the skill changes.
- **The file list and the frontmatter block are not separate sections.** Skill details and the raw preview replace them; the scan still carries the file facts, and a later ticket can add them without changing this header.
- **Installation order is the scan's:** agents in registry order, and within an agent by resolved path. A Shadowed card can therefore precede the copy that takes precedence.
- **Captions under a path, one per condition:** `Not loaded — the copy at <path> takes precedence` for a Shadowed Installation when the scan holds the source that takes precedence (the generic `Not loaded — a later source holds this name` when it does not), `Identical to the <agent> copy` for equal tree hashes, and `Installed from <origin> on <date>` where a managed record exists. The last one exists nowhere else in the app, and its absence is what makes a Detected card read as Detected rather than as a bug.
- **Origin and installation date appear only for Managed and Drifted Installations.** Detected ones have no managed record, and inventing "unknown" for them would be a second kind of absence.
- **The `⋯` menus.** The skill header's `⋯` holds `Reveal in Finder` and `Install to another agent…` (hidden when every writable agent already has the skill). An Installation card's `⋯` holds the same two plus `Remove…` (danger). Remove is never at the skill level: a skill spans several agents, and only the card can name the copy it would delete.
- **Nothing on this pane writes anything except the two flows below.** No rename, no edit, no duplicate, no add-to-agent-in-bulk.

## The four relations, as the pane shows them

- **Same files** — one path, several agents: several Installation cards sharing a path. No merging, no note.
- **Same skill** — the shadowed card with its caption. It stays actionable: removing it is a legitimate cleanup.
- **Same content** — the `Identical to the … copy` caption. Evidence only; it never merges cards or reorders them, and it is computed for the handful of Installations sharing a name when the name has more than one copy on disk, never across a whole scan.
- **Shadowed** — the condition, not a status. It is the sharp case: the files are untouched and the status does not move, so without the caption a user would never learn their installation stopped mattering.

## Install

**Entry points.** `Install skill…` in the list header; `Install to another agent…` in the skill header's `⋯` and on an Installation card.

1. **Choose the agent first.** The list header button opens a popover listing the writable agents, each with its resolved skills path; unavailable ones are disabled and show that path. There is deliberately no default target: two of the three writable agents' folders are read by others, so "which agent" is the consequential decision and the preview is where that consequence is explained. Menu items for agents that already hold the skill are hidden — installing the same name twice for one agent would only shadow one copy. Read-only agents (Cursor and Copilot) never appear: Harnspace has no write path for their skills, and the Agents screen states that beside their capability matrix rather than leaving the absence unexplained.
2. **Choose the directory.** For a new skill, main runs `dialog.showOpenDialog` inside `writes:previewInstall`, so the folder never reaches the renderer. Dismissing it is `{ kind: 'cancelled' }`: the section changes nothing and shows no error.
3. **Read the preview.** An attached sheet, 480px wide, on `surface-raised` with the `sheet` elevation and the `scrim` behind it. For an install it shows: the skill's name, the target agent, the resolved `targetPath` in `mono`, `7 files · 14 KB`, the target's status labelled **as of the last scan**, then `otherReaders` as a sentence when the target folder is one other agents read or would read once their agent is set up, then conflicts and warnings. Available readers are said to read the folder now; potential readers are named separately as reading it once their agent is set up. There is no per-file list on install; the count and the size are the fact the decision needs.
4. **Conflicts block.** `target-exists`, `source-invalid`, `source-not-directory`, `source-absent`, `escaping-symlink` and `agent-unavailable` produce a sheet with no Install button: an explanation, `Cancel`, and `Reveal in Finder`. A `source-invalid` sheet says the folder is not a skill the target agent accepts and points at `SKILL.md` and frontmatter; the plan’s log message names the agent and the exact rule, such as “Codex requires a description in SKILL.md frontmatter”. There is no overwrite path anywhere in the app. Installing from a linked Installation is not a conflict: it writes a real folder holding the referent's files, named after the link, and only a link inside that tree which leaves it still blocks with `escaping-symlink`.
5. **Install.** The button sends `writes:execute({ planId })`. The sheet becomes a progress surface showing the journal's own steps — preparing, backing up, writing, moving into place, verifying — with exactly one indeterminate indicator on the current step. These are the states the write path reports; inventing a friendlier sequence would be a second truth about the same moment.
6. **On commit** the sheet says `Installed` and that the skill is now Managed, then shows the terminal `Verified` state: the SHA-256 tree hash the executor matched after moving the files into place, truncated inline with `Show full hash` revealing the whole digest, not merely that the write was planned. A restore that writes files shows the same hash; a remove and a restore of an absent target read `Target absent` as their verified evidence. It closes itself only when a newer successful scan confirms the row, not on any state push: a failed follow-up pass keeps it open with `Write committed; the inventory refresh failed.` and `Rescan`, and a successful pass that reports another status names that status. `Done` stays as the way out, so a scan can never strand the sheet.
7. **On failure** the sheet stays, names the write's failing step, and offers the retained backup with Reveal. There is no retry: the plan was consumed, and re-running it would be a different write.

**A write cannot be cancelled.** `ipc.md` has no cancel for writes, so the sheet hides its cancel affordance while running and says so. The alternative — a Cancel button that does nothing — is worse than the sentence.

**`plan-stale`** — the plan was invalidated by an import, another write, or ten minutes — turns the sheet into "This preview expired", with `Preview again`. For an `Install to another agent…` this costs nothing. For an install from a local directory the folder was never known to the renderer, so previewing again shows the picker again, and the copy says so. A channel that kept the chosen directory would break `ipc.md`'s no-paths-on-the-bridge rule; this is recorded as a deferred cost, not a defect.

## Remove

**Only from an Installation card's `⋯` menu — never from the list or the skill header**, because a skill spans several agents and only the card can name which copy it would delete. A Shadowed Installation is removable on the same terms. A read-only agent's card has no `Remove…` item — Harnspace has no write path for Cursor or Copilot skills — and the Agents screen explains that beside the agent's capability matrix, so the missing item is a stated capability rather than a hidden control.

1. **The sheet is the preview.** It shows the target, `N paths will be deleted`, who created the files (`Harnspace, from <origin>` or `Another tool or a person — not Harnspace`), the whole path list as a scrollable `mono` list (200 drawn, then `and N more`; the count above it is the true one), and — when `otherReaders` is not empty — a warning naming every other agent that reads the folder and saying that Harnspace cannot remove a copy for one agent and keep it for another. A potential reader is named too, but as reading the folder once its agent is set up, because nothing is installed for it yet.
   **A flat skill has one path.** OpenCode's `<id>.md` is removed through the same sheet: the target line names the file, the count reads `1 path will be deleted`, the list shows that path once, and the same backup, confirm and outcome apply. There is no folder row and no folder to reveal, because there is no folder.

2. **The destructive button is the explicit confirm.** `scope.md`'s "backup → explicit confirm → delete" is satisfied by the sheet: it has already listed every path and named every reader, so a second modal or a typed confirmation would be ceremony that teaches nothing. When an available reader exists the label is `Remove anyway`; a potential reader alone keeps `Remove`, because removing the copy strands nothing it can load today.
3. **Execution and outcome** are the install's, with three steps instead of five, and a `Removed` state whose note points at `Settings → Backups`.

**Restore is not this section's flow.** It is entered from `Settings → Backups`, so its preview, its outcomes and F-03's cases belong to that screen (#82), not to an Installation card or this sheet. Its preview and committed outcome use the same available/potential readers sentence as install and remove; a backup taken before the target existed restores by deleting, so that sentence warns readers lose the files they load.

A restore preview names every path the whole-tree swap touches, not only the differences: **created** paths that are missing now, **replaced** paths whose content or type changed, **deleted** paths the backup does not hold, and **unchanged** paths that are identical but are still rewritten byte for byte. Each category shows its true count and draws at most 200 paths, then `and N more`; a healthy unchanged tree still lists its rewritten paths. The committed sheet reads the outcome the plan recorded, so it never claims Managed unconditionally: a backup carrying the managed record says **Restored as Managed**, a backup without one says **Restored as Detected** and explains that no managed record came back, and a `before` backup of an absent target says it **restored the previous absent state; the Installation was removed**. The Backups page states the same three possibilities rather than promising a return to Managed. The committed sheet keeps that plan-derived claim and never silently replaces it: if the follow-up scan succeeds but reports the Installation at another status, the sheet stays open and names what the scan found (for example Broken), because the write's journal and the inventory are two different facts.

## The command palette

`⌘K` opens a floating overlay — glass over the window with the `scrim` behind it — with a field and a list.

- **It filters command labels only.** Skills, plugins and MCP entries are not in it: the list's search already searches skills, and a palette that duplicated it would be a second, weaker list and would reopen the global-search decision `scope.md` defers.
- **Commands:** `Install skill…`, `Rescan now`, `Reveal selected skill in Finder` (disabled with no selection, still listed), navigation to the five sections, and navigation to the four Settings panes. Navigation commands run immediately; a command never asks for confirmation, and the only confirmation in this section belongs to a write, which the palette does not perform directly.
- **Arrow keys move, `Return` runs, `Esc` or a click on the scrim dismisses.** The palette is a listbox with an accessible name, not a focus trap.
- **It is app-wide but written down here**, because #8 is the ticket that defined it. A later shell document inherits this section rather than re-deciding it.

## Keyboard

| Key                  | Where                    | Effect                                                   |
| -------------------- | ------------------------ | -------------------------------------------------------- |
| `⌘K`                 | anywhere                 | open or close the palette                                |
| `⌘F`                 | anywhere                 | focus and select the search field                        |
| `↑` `↓`              | palette                  | move the highlighted command                             |
| `↑` `↓`              | list, no field focused   | move the selection; the first `↓` selects the first row  |
| `Return`             | palette                  | run the highlighted command                              |
| `Return`             | list                     | focus the detail pane for scrolling and reading          |
| `Esc`                | palette open             | close the palette                                        |
| `↑` `↓` `Home` `End` | popover or `⋯` menu open | move through its items, wrapping at the edges            |
| `Esc`                | popover or `⋯` menu open | close it and return focus to the button that opened it   |
| `Esc`                | sheet open, not running  | cancel or close it                                       |
| `Esc`                | search field focused     | clear the search and the status chip and leave the field |
| `Esc`                | list or detail focused   | clear the selection, returning to `/skills`              |

- **Arrow keys replace rather than push history.** The window has no back or forward affordance, so held arrows must not fill a stack nobody can see. Selection is a `replace` navigation.
- **`Esc` is contextual and does exactly one thing.** It is never a shortcut that both closes a layer and clears a filter.
- **The status chips are ordinary buttons.** Tab reaches them, and Space or Return toggles one; they are not a second keyboard model.
- **The `⋯` menus and the install picker are one keyboard model.** ArrowUp/ArrowDown move with wrap-around, Home/End go to the edges, and Escape closes the menu and returns focus to the button that opened it. The first item takes focus when a menu opens.

## States

Eight, all reachable in the prototype through its states bar:

| State                                              | What the list says                                                                                                        | What the detail says                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| A scan is running                                  | the list header; `Scanning…` with one indeterminate indicator and the current `agent · source` above the last scan's rows | the previous result stands                                     |
| No scan has finished                               | the list header with `0 skills`; `No scan yet…` with `Rescan`                                                             | the placeholder                                                |
| No skills found                                    | the list header with `0 skills`; the empty state, naming the five agents' folders that were read, with `Rescan`           | the placeholder                                                |
| No agents selected                                 | the list header with `0 skills` and a disabled `Install skill…`; `No agents are selected…` with `Open Settings → Agents`  | the placeholder                                                |
| The filter matches nothing                         | `No skills match "<text>"` with `Clear the filter`, or `No <status> skills.` with `Show all`, inside the list             | unchanged                                                      |
| A source could not be read, or a kind is `partial` | a persistent strip above list and detail, naming the agent and offering `Reveal in Finder`                                | unchanged                                                      |
| A Broken skill is selected                         | —                                                                                                                         | the problem message in a notice, Broken chips, no other change |
| A write fails                                      | —                                                                                                                         | the sheet keeps its place and names the failing step           |

- **The list header, search field and chips stay visible in every state.** A zero state sits under them; it is not the header's replacement. The count goes to `0` when the scan produced no rows.
- **No skeletons.** A scan of tens of skills is quick, and skeleton rows would flash. The one animated thing is the indeterminate indicator, which the visual language permits for exactly this.
- **The unreadable-source strip is persistent, not a toast.** Absence must not read as "you have none of these"; a message that disappears has taught the user that the emptiness was real.
- **"No agents selected" is not the same state as "no skills found".** The first is fixable in Settings, the second is not.
- **A skill whose every Installation is Shadowed does not exist** and is not a state to design. Within one (agent, kind) the highest-precedence source's copy is by definition unshadowed, so any skill with an Installation has at least one live one; the near case is a skill whose _Managed_ copy is shadowed, which `pdf-tools` in the prototype shows.
- **Copy is not decided here.** Each state states what it must communicate; the words land with the map's open copy-and-tone decision, using the glossary's avoided terms as the floor.

## Writing down what the Dashboard may link to

A condition in the Dashboard's attention list links to `/skills/<normalised name>`, optionally with `?agent=<agentId>&source=<sourceId>` to name the Installation that caused it. The detail scrolls that Installation into view and gives it a one-time emphasis. The list's contents, and the link shapes for MCP and plugin rows, are [`dashboard-ux.md`](dashboard-ux.md)'s.

## Deferrals

| Deferred                                                                 | Why not now                                                                                        | Traced to                                        |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Keeping the chosen directory across a `plan-stale` retry                 | Would need a channel that carries a path, which `ipc.md` refuses                                   | [`ipc.md`](../architecture/ipc.md)               |
| Cancelling a write in flight                                             | The write path has no cancel state, and a half-written tree is worse than a finished one           | [`write-path.md`](../architecture/write-path.md) |
| A resizable list column, with its persisted width                        | A preference this section does not otherwise have                                                  | —                                                |
| Per-agent marks in the list rows                                         | Four marks per row read as decoration; the detail's header lists them                              | this document                                    |
| The separate Files and Frontmatter sections                              | The detail shows Skill details and the raw content preview instead; the facts are kept by the scan | this document                                    |
| Sorting and grouping the list                                            | One order, learned once                                                                            | this document                                    |
| Virtualising a very long list                                            | A performance question for a real home, not a composition change                                   | #13                                              |
| Rendering a skill's Markdown body                                        | The preview is raw text; rendering needs a sanitiser for content the app does not trust            | [`scope.md`](scope.md)                           |
| Full-text or ranked search, cross-kind search, search inside the palette | `scope.md` defers all three                                                                        | [`scope.md`](scope.md)                           |
| Editing, renaming or duplicating a skill                                 | Out of scope for the MVP                                                                           | [`scope.md`](scope.md)                           |
| The Dashboard's attention list itself                                    | Composed in [`dashboard-ux.md`](dashboard-ux.md)                                                   | #26                                              |

## The prototype

`docs/prototypes/screens/skills/index.html`, served by `pnpm prototypes` at `/skills/`. It is a standalone Vite page that imports the app's components through `@`, so it shows the code that ships rather than a copy of it. `pnpm prototypes:shots` writes every state in both themes to `test-results/prototypes/skills/`; the PNGs are not committed.

A fixed bar above the window — prototype chrome, not the app — sets the eight canonical states and thirteen extras, toggles the theme and the rail, and records the no-op reveals. The extras are the three selection shapes, Partial source, and the write flow's phases: Install targets, Install preview, Install blocked, Install running, Install complete, Remove preview, Remove running, Remove failed and Remove complete. None of the canonical eight is marked `N/A`: the filter's state narrows the list and leaves the detail unchanged, which is what the screen shows. The theme toggle is the visual language's.

Nine fixtures, each proving one rule:

| Skill              | Proves                                                                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `deploy`           | one Managed copy plus three Detected fan-out from `~/.agents/skills`; the summary chip reading Managed; four agent marks in the detail |
| `code-review`      | Drifted, and a write that lands as Managed without lifting the summary above Drifted; three agent marks                                |
| `release-notes`    | Broken, a `missing-required-field` problem, and a row with no description                                                              |
| `invoice-parser`   | Detected only, with the same-content caption                                                                                           |
| `pdf-tools`        | a Shadowed Managed Installation beside the live copy that takes precedence, and a skill whose Managed copy is shadowed                 |
| `deploy / staging` | a name with a slash and spaces, and a description long enough to truncate                                                              |
| `figma-to-code`    | 240 files, a 200-path list then `and 40 more`, a Managed origin and a folder three other agents read                                   |
| `changelog`        | OpenCode's flat `.md` skill: one file, no directory                                                                                    |
| `handoff`          | no description at all, on an agent that does not require one                                                                           |

Three honest gaps, marked in the page: the folder picker is skipped between the agent popover and the preview; `Reveal in Finder` is a no-op reported in the prototype bar; and the agent marks are Lucide glyphs standing in for the vendored trademarks, which the real app draws.

Two further states are implemented but not reachable from this fixture home: the preview's warning branch, because every writable folder exists and no skill is near the 5,000-file cap, and a disabled agent in the target list, because every writable agent is present. The remove preview's other creator branch is reachable by opening `Remove…` on a Detected skill such as `handoff`; the bar's remove states use the Managed `figma-to-code` copy so the origin and the 200-path cap read in one sheet.

## Interaction tests this implies

The browse half — search, status chips, selection, route and the unreadable-source strip — lives in `test/unit/skills-view.test.ts`; the sheet rows are written with the write-path milestone (#36–#40). #13 owns the sequence.

- `⌘F` focuses and selects the search field from anywhere in the section; `Esc` clears the search and the status chip before it clears the selection.
- Arrow keys replace history entries rather than pushing them, and the first `↓` from an empty selection selects the first row.
- A search or a status chip that hides the selected skill leaves the detail pane and the route untouched.
- `Issues` equals Drifted plus Broken; each chip's count follows the search text; `All` clears the status filter.
- The list chip equals the worst non-shadowed Installation status, and changes when a shadowed copy becomes the live one.
- The detail's health chip reads `Healthy` for Managed and Detected, and the worst attention status otherwise.
- The rail restore control is present exactly while the sidebar is collapsed, and returns it to the open width.
- Every sheet blocks dismissal while a write is running.
- Read-only agents never appear in install targets, and their Installation cards have no `Remove…` item; the Agents screen explains both beside that agent's capability matrix.
- A `plan-stale` response re-opens the preview and, for a path install, the picker.
- The unreadable-source strip appears whenever any selected agent's skill source is `unreadable` or `partial`, and never in any other state.
