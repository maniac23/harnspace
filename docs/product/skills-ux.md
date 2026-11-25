# Skills: the split view and the install flow

How the Skills section is composed, what one row says, how the four statuses read, what the detail pane shows, and what happens between clicking `Install skill…` and a new Managed Installation appearing. The prototype this document was agreed through is [`docs/prototypes/skills`](../prototypes/skills/index.html).

Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md); the statuses and their precedence are [`discovery.md`](../architecture/discovery.md)'s; the plan a preview shows is [`write-path.md`](../architecture/write-path.md)'s; the bridge, the `planId` handshake and the error codes are [`ipc.md`](../architecture/ipc.md)'s; routes and their params are [`renderer-host.md`](../architecture/renderer-host.md)'s; every colour, type step, radius, elevation and duration is [`DESIGN.md`](../design/DESIGN.md)'s, with values in [`tokens.json`](../../src/tokens/tokens.json).

## Scope

Owned here: the section's composition, the list row and its Skill status summary, the filter, the detail pane's sections, the install and remove flows including the preview sheet's states, the command palette, the keyboard model, and the states this section must have.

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
| Icon set                                                                                        | `@lucide/vue`, the settled set's maintained package                                         |

Three things are already fixed and are not reopened here: the route is `/skills` with `/skills/:name` as a child route so the list stays mounted; the filter is in memory; nothing is persisted, including the selection and the scroll position.

## Composition

```
sidebar (size-sidebar-width) │ toolbar (size-toolbar)
                             │ list (size-list-width) │ detail (fills)
```

- **The list is a fixed width and the split does not resize.** `size-list-width` is a token because the visual language forbids inventing a size per view. A resizable divider is rejected: it would need a persisted width, and the only home for one is a new `app_meta` key for a preference this section does not have.
- **The list and the detail scroll independently.** The toolbar never scrolls away.
- **Selection is the route.** `/skills` with no selection shows a placeholder detail pane; the section never rewrites itself to `/skills/<first-skill>` on load, because a stale deep link and a deliberate choice would then look identical.
- **The detail stays mounted while the filter narrows the list.** Typing never changes the route, and never blanks the pane the user is reading.
- **Row order is the normalised name, ascending, casefolded.** No sort control; one order means a row's position is not something to re-learn. Filtering preserves it.
- **The list is not paginated or virtualised in the MVP.** The scan's listing cap bounds the count; if a real home produces a list long enough to need virtualisation, that is a performance ticket, not a composition change.

## The toolbar

Left to right: the title `Skills`; a spacer; the freshness note; the filter; `Install skill…`.

- **Freshness is said once, here.** `Scanned 2 minutes ago`, recomputed from `scan.completedAt`, in `text-subtle`. Every status on the screen is as of that scan, and the toolbar is the only place that says so — repeating it per pane would be noise that the user stops reading.
- **No skill count in the toolbar.** The title, the freshness note and a 200px filter already claim 52px; counts live in the detail's meta line and in the empty states, which need them to be useful.
- **`Install skill…` is the section's one primary action** and is disabled when no writable agent is available or no agents are selected. It is visible in every state; the toolbar never disappears.

## The list row

One line, `size-row-list`: the name in `base-medium`, the description in `text-muted` at `small` and truncated, and the status summary right-aligned.

- **The description is what the filter also searches**, so it belongs in the row; a row that matched on text it does not show would look arbitrary.
- **A skill with no description shows its name and nothing else.** No placeholder text, no dimmed dash: a missing description is a fact about the file, and `release-notes` is `Broken` for exactly that reason.
- **One chip per row, and it is a summary, not a fact.** It shows **Skill status** — the worst Installation status among the skill's non-shadowed Installations, ordered Broken > Drifted > Managed > Detected. A skill usually spans several agents, so the row cannot say "Managed" and mean it about every copy; the detail breaks it down, and the chip's own label is the honest summary.
- **Per-agent marks are rejected.** Four small marks per row read as decoration at 11px, and the one thing a user needs from the list is which skills need attention.
- **Long names truncate with an ellipsis and keep the chip.** Names are not ours to shorten; the detail always shows the whole name.

## How the four statuses read

| Status   | Text       | Colour           | Shape                |
| -------- | ---------- | ---------------- | -------------------- |
| Managed  | `Managed`  | `text-muted`     | none                 |
| Detected | `Detected` | `text-subtle`    | none                 |
| Drifted  | `Drifted`  | `status-drifted` | exclamation glyph    |
| Broken   | `Broken`   | `status-broken`  | triangle-alert glyph |

- **One component, used in the list and the detail.** The same chip carries the same label everywhere, so a row's summary and a row's Installation can be compared without translating.
- **Managed and Detected are neutral text with no pill and no glyph.** They are the ordinary states; giving them a shape would make attention the normal case. The visual language's rule is that status is never colour alone — these two carry no colour, so the label is the whole signal.
- **Drifted and Broken carry the shape as well as the colour and the word.** Colour-blind or not, the glyph is what makes them findable in a list.
- **A Shadowed Installation is not a fifth status.** It keeps its status, is excluded from the list and from counts, and is described in the detail — see below.
- **Nothing displays an Installation status as "installed", "unmanaged" or "modified".** Those are the glossary's avoided terms.

## The filter

The field sits in the toolbar, right of the freshness note, ~200px wide, `size-control-md` tall, `border-control` outline. `⌘F` focuses and selects it; `Esc` clears it.

- **Semantics are `scope.md`'s:** case-insensitive substring over the name and the description, in memory, per keystroke. No FTS, no ranking, no fuzzy matching, no search across kinds.
- **A filter that matches nothing shows a row inside the list** — `No skills match "<text>"` with `Clear the filter` — not a hero empty state. The section is not empty; the query is.
- **The filter never changes the route.** If the selected skill stops matching, the detail keeps rendering it; the row is simply not in the list. Silently clearing a selection mid-keystroke loses the user's place and makes the pane blink.
- **The filter survives a rescan and a state change.** It is view state, so it lives in the renderer and dies with the window.

## The detail pane

Order, top to bottom:

1. **Header** — the name at `title-2`; a meta line in `small`/`text-subtle`: `N agents · N files · <primary path>`; then the description at `body`/`text-muted`. `N agents` counts non-shadowed Installations; the primary path is the first one's.
2. **A Broken notice** when the skill has a `resource-broken` problem: the problem's message in a left-bordered `notice`, above the Installations. The status chip says something is wrong; this says what.
3. **Installations** — never truncated, never collapsed. Columns: agent, source role (`native` or `compat`, `caption`), path with its captions, status, and a trailing `⋯` action button.
4. **Files** — a flat list, paths relative to the skill directory, `mono`, sizes right-aligned and tabular. The first 100 are drawn, then `and N more`.
5. **Frontmatter** — collapsed by default, a two-column key/value block in `mono`, keys and values verbatim including keys this app does not know.

- **The `SKILL.md` body is not rendered.** `scope.md` gives the detail frontmatter, description and file list; a Markdown renderer would be a new sanitiser for content the app does not trust, and a skill's body is written for an agent, not for this screen.
- **Installation order is the scan's:** agents in registry order, and within an agent by resolved path. A Shadowed row can therefore precede the copy that wins.
- **Captions under a path, one per condition:** `Not loaded — a later source holds this name` for a Shadowed Installation, `Identical to the <agent> copy` for equal tree hashes, and `Installed from <origin> on <date>` where a managed record exists. The last one exists nowhere else in the app, and its absence is what makes a Detected row read as Detected rather than as a bug.
- **Origin and installation date appear only for Managed and Drifted Installations.** Detected ones have no managed record, and inventing "unknown" for them would be a second kind of absence.
- **The `⋯` menu** holds `Reveal in Finder`, `Install to another agent…` (hidden when every writable agent already has the skill) and `Remove…` (danger). Reveal is a menu item and not a row button because three inline buttons per row cost the path column its width.
- **Nothing on this pane writes anything except the two flows below.** No rename, no edit, no duplicate, no add-to-agent-in-bulk.

## The four relations, as the pane shows them

- **Same files** — one path, several agents: several Installation rows sharing a path. No merging, no note.
- **Same skill** — the shadowed row with its caption. It stays actionable: removing it is a legitimate cleanup.
- **Same content** — the `Identical to the … copy` caption. Evidence only; it never merges rows or reorders them, and it is computed for the handful of Installations sharing a name when the name has more than one copy on disk, never across a whole scan.
- **Shadowed** — the condition, not a status. It is the sharp case: the files are untouched and the status does not move, so without the caption a user would never learn their installation stopped mattering.

## Install

**Entry points.** `Install skill…` in the toolbar, and `Install to another agent…` on an Installation row.

1. **Choose the agent first.** The toolbar button opens a popover listing the writable agents, each with its resolved skills path; unavailable ones are disabled and show that path. There is deliberately no default target: two of the three writable agents' folders are read by others, so "which agent" is the consequential decision and the preview is where that consequence is explained. Row menu items for agents that already hold the skill are hidden — installing the same name twice for one agent would only shadow one copy.
2. **Choose the directory.** For a new skill, main runs `dialog.showOpenDialog` inside `writes:previewInstall`, so the folder never reaches the renderer. Dismissing it is `{ kind: 'cancelled' }`: the section changes nothing and shows no error.
3. **Read the preview.** An attached sheet, 480px wide, on `surface-raised` with the `sheet` elevation and the `scrim` behind it. For an install it shows: the skill's name, the target agent, the resolved `targetPath` in `mono`, `7 files · 14 KB`, the target's status labelled **as of the last scan**, then `otherReaders` as a sentence when the target folder is one other agents read, then conflicts and warnings. There is no per-file list on install; the count and the size are the fact the decision needs.
4. **Conflicts block.** `name-taken`, `source-unstaged`, `escaping-symlink`, `agent-unavailable` and `not-install-target` produce a sheet with no Install button: an explanation, `Cancel`, and `Reveal in Finder`. There is no overwrite path anywhere in the app.
5. **Install.** The button sends `writes:execute({ planId })`. The sheet becomes a progress surface showing the journal's own steps — preparing, backing up, writing, moving into place, verifying — with exactly one indeterminate indicator on the current step. These are the states the write path reports; inventing a friendlier sequence would be a second truth about the same moment.
6. **On commit** the sheet says `Installed` and that the skill is now Managed, with a `Done` button. It closes itself when the next state push arrives, because the row that proves success is produced by the scan that follows the write. `Done` exists so a failed scan can never strand the sheet.
7. **On failure** the sheet stays, names the write's failing step, and offers the retained backup with Reveal. There is no retry: the plan was consumed, and re-running it would be a different write.

**A write cannot be cancelled.** `ipc.md` has no cancel for writes, so the sheet hides its cancel affordance while running and says so. The alternative — a Cancel button that does nothing — is worse than the sentence.

**`plan-stale`** — the plan was invalidated by an import, another write, or ten minutes — turns the sheet into "This preview expired", with `Preview again`. For an `Install to another agent…` this costs nothing. For an install from a local directory the folder was never known to the renderer, so previewing again shows the picker again, and the copy says so. A channel that kept the chosen directory would break `ipc.md`'s no-paths-on-the-bridge rule; this is recorded as a deferred cost, not a defect.

## Remove

**Only from an Installation row's `⋯` menu** — never from the list, because a skill spans several agents and a list row cannot name which copy it would delete. A Shadowed Installation is removable on the same terms.

1. **The sheet is the preview.** It shows the target, `N paths will be deleted`, who created the files (`Agent Hub, from <origin>` or `Another tool or a person — not Agent Hub`), the whole path list as a scrollable `mono` list (200 drawn, then `and N more`; the count above it is the true one), and — when `otherReaders` is not empty — a warning naming every other agent that reads the folder and saying that Agent Hub cannot remove a copy for one agent and keep it for another.
2. **The destructive button is the explicit confirm.** `scope.md`'s "backup → explicit confirm → delete" is satisfied by the sheet: it has already listed every path and named every reader, so a second modal or a typed confirmation would be ceremony that teaches nothing. When other agents read the folder the label is `Remove anyway`.
3. **Execution and outcome** are the install's, with three steps instead of five, and a `Removed` state whose note points at `Settings → Backups`.

## The command palette

`⌘K` opens a floating overlay — glass over the window with the `scrim` behind it — with a field and a list.

- **It filters command labels only.** Skills, plugins and MCP entries are not in it: the list's filter already searches skills, and a palette that duplicated it would be a second, weaker list and would reopen the global-search decision `scope.md` defers.
- **Commands:** `Install skill…`, `Rescan now`, `Reveal selected skill in Finder` (disabled with no selection, still listed), navigation to the five sections, and navigation to the four Settings panes. Navigation commands run immediately; a command never asks for confirmation, and the only confirmation in this section belongs to a write, which the palette does not perform directly.
- **Arrow keys move, `Return` runs, `Esc` or a click on the scrim dismisses.** The palette is a listbox with an accessible name, not a focus trap.
- **It is app-wide but written down here**, because #8 is the ticket that defined it. A later shell document inherits this section rather than re-deciding it.

## Keyboard

| Key      | Where                   | Effect                                                  |
| -------- | ----------------------- | ------------------------------------------------------- |
| `⌘K`     | anywhere                | open or close the palette                               |
| `⌘F`     | anywhere                | focus and select the filter                             |
| `↑` `↓`  | palette                 | move the highlighted command                            |
| `↑` `↓`  | list, no field focused  | move the selection; the first `↓` selects the first row |
| `Return` | palette                 | run the highlighted command                             |
| `Return` | list                    | focus the detail pane for scrolling and reading         |
| `Esc`    | palette open            | close the palette                                       |
| `Esc`    | popover open            | close the popover                                       |
| `Esc`    | sheet open, not running | cancel or close it                                      |
| `Esc`    | filter focused          | clear the filter and leave the field                    |
| `Esc`    | list or detail focused  | clear the selection, returning to `/skills`             |

- **Arrow keys replace rather than push history.** The window has no back or forward affordance, so held arrows must not fill a stack nobody can see. Selection is a `replace` navigation.
- **`Esc` is contextual and does exactly one thing.** It is never a shortcut that both closes a layer and clears a filter.
- **The `⋯` menu is reachable from the keyboard** and its items are ordinary focusable elements.

## States

Eight, all reachable in the prototype through its states bar:

| State                                              | What the list says                                                                           | What the detail says                                           |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| A scan is running                                  | `Scanning…`, one indeterminate indicator, the current `agent · source` from `onScanProgress` | the previous result stands                                     |
| No scan has finished                               | `No scan has finished yet…` with `Rescan`                                                    | the placeholder                                                |
| No skills found                                    | the empty state, naming the five agents' folders that were read, with `Rescan`               | the placeholder                                                |
| No agents selected                                 | `No agents are selected…` with `Open Settings → Agents`                                      | the placeholder                                                |
| The filter matches nothing                         | a row inside the list, with `Clear the filter`                                               | unchanged                                                      |
| A source could not be read, or a kind is `partial` | a persistent strip above list and detail, naming the agent and offering `Reveal in Finder`   | unchanged                                                      |
| A Broken skill is selected                         | —                                                                                            | the problem message in a notice, Broken chips, no other change |
| A write fails                                      | —                                                                                            | the sheet keeps its place and names the failing step           |

- **No skeletons.** A scan of tens of skills is quick, and skeleton rows would flash. The one animated thing is the indeterminate indicator, which the visual language permits for exactly this.
- **The unreadable-source strip is persistent, not a toast.** Absence must not read as "you have none of these"; a message that disappears has taught the user that the emptiness was real.
- **"No agents selected" is not the same state as "no skills found".** The first is fixable in Settings, the second is not.
- **A skill whose every Installation is Shadowed does not exist** and is not a state to design. Within one (agent, kind) the highest-precedence source's copy is by definition unshadowed, so any skill with an Installation has at least one live one; the near case is a skill whose _Managed_ copy is shadowed, which `pdf-tools` in the prototype shows.
- **Copy is not decided here.** Each state states what it must communicate; the words land with the map's open copy-and-tone decision, using the glossary's avoided terms as the floor.

## Writing down what the Dashboard may link to

A condition in the Dashboard's attention list links to `/skills/<normalised name>`, optionally with `?agent=<agentId>&source=<sourceId>` to name the Installation that caused it. The detail scrolls that Installation into view and gives it a one-time emphasis. The list's contents, and the link shapes for MCP and plugin rows, are [`dashboard-ux.md`](dashboard-ux.md)'s.

## Deferrals

| Deferred                                                                 | Why not now                                                                              | Traced to                                        |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Keeping the chosen directory across a `plan-stale` retry                 | Would need a channel that carries a path, which `ipc.md` refuses                         | [`ipc.md`](../architecture/ipc.md)               |
| Cancelling a write in flight                                             | The write path has no cancel state, and a half-written tree is worse than a finished one | [`write-path.md`](../architecture/write-path.md) |
| A resizable list column, with its persisted width                        | A preference this section does not otherwise have                                        | —                                                |
| Per-agent status marks in the list                                       | Four marks per row read as decoration                                                    | this document                                    |
| Sorting and grouping the list                                            | One order, learned once                                                                  | this document                                    |
| Virtualising a very long list                                            | A performance question for a real home, not a composition change                         | #13                                              |
| Rendering a skill's Markdown body                                        | New surface, new sanitiser, content written for an agent                                 | [`scope.md`](scope.md)                           |
| Full-text or ranked search, cross-kind search, search inside the palette | `scope.md` defers all three                                                              | [`scope.md`](scope.md)                           |
| Editing, renaming or duplicating a skill                                 | Out of scope for the MVP                                                                 | [`scope.md`](scope.md)                           |
| The Dashboard's attention list itself                                    | Composed in [`dashboard-ux.md`](dashboard-ux.md)                                         | #26                                              |

## The prototype

`docs/prototypes/skills/index.html`, opened directly or over any static server. `node build.mjs` regenerates `tokens.css` from [`tokens.json`](../../src/tokens/tokens.json); no value is restated by hand. No framework, no build of the app, no screenshots in git.

A fixed bar at the top of the page — part of the prototype, not the app — sets the five environment states, toggles the unreadable-source strip, and opens each sheet at a chosen step, so every state above is one click away. The theme toggle is the visual language's.

Nine fixtures, each proving one rule:

| Skill              | Proves                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `deploy`           | one Managed copy plus three Detected fan-out from `~/.agents/skills`; the summary chip reading Managed |
| `code-review`      | Drifted, and a write that lands as Managed without lifting the summary above Drifted                   |
| `release-notes`    | Broken, a `missing-required-field` problem, and a row with no description                              |
| `invoice-parser`   | Detected only, with the same-content caption                                                           |
| `pdf-tools`        | a Shadowed Managed Installation beside its live winner, and a skill whose Managed copy is shadowed     |
| `deploy / staging` | a name with a slash and spaces, and a description long enough to truncate                              |
| `figma-to-code`    | 140 files: `and 40 more`, and a 140-path remove list                                                   |
| `changelog`        | OpenCode's flat `.md` skill: one file, no directory                                                    |
| `handoff`          | no description at all, on an agent that does not require one                                           |

Two honest gaps, marked in the page: the folder picker is skipped between the agent popover and the preview, and `Reveal in Finder` is a no-op reported in the prototype bar.

## Interaction tests this implies

The browse half — filter, selection, route and the unreadable-source strip — lives in `test/unit/skills-view.test.ts`; the sheet rows are written with the write-path milestone (#36–#40). #13 owns the sequence.

- `⌘F` focuses the filter from anywhere in the section; `Esc` clears the filter before it clears the selection.
- Arrow keys replace history entries rather than pushing them, and the first `↓` from an empty selection selects the first row.
- A filter that hides the selected skill leaves the detail pane and the route untouched.
- The list chip equals the worst non-shadowed Installation status, and changes when a shadowed copy becomes the live one.
- Every sheet blocks dismissal while a write is running.
- A `plan-stale` response re-opens the preview and, for a path install, the picker.
- The unreadable-source strip appears whenever any selected agent's skill source is `unreadable` or `partial`, and never in any other state.
