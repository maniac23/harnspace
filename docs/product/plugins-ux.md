# Plugins: the split view and the bundle detail

How the Plugins section lists the bundles the agents keep on disk, what one row says, what the detail pane shows, and how the section states its absences. The prototype this document was agreed through is [`docs/prototypes/screens/plugins`](../prototypes/screens/plugins/index.html), served by `pnpm prototypes` at `/plugins/`.

Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md); statuses, precedence and shadowing are [`discovery.md`](../architecture/discovery.md)'s; plugin formats, manifests and what a bundle contains are [`adapters.md`](../architecture/adapters.md)'s; the pushed state is [`ipc.md`](../architecture/ipc.md)'s; routes and their params are [`renderer-host.md`](../architecture/renderer-host.md)'s; every colour, type step, radius and duration is [`DESIGN.md`](../design/DESIGN.md)'s, with values in [`tokens.json`](../../src/tokens/tokens.json). The agent marks and their terms are [`icons.md`](../design/icons.md)'s; the scan facts the detail prints are [ADR-0015](../adr/0015-plugin-detail-reads-the-bundle.md)'s.

## Scope

Owned here: the section's composition, the list header's search and agent facets, the row and its contents summary, the detail pane's sections, the states this section must have, and the keyboard model.

Owned elsewhere, and not restated:

| Concern                                                                         | Owner                                                       |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Installation statuses, precedence, shadowing, name normalisation, scan ordering | [`discovery.md`](../architecture/discovery.md)              |
| Plugin manifests, bundle contents, the modified-time walk and its cap           | [`adapters.md`](../architecture/adapters.md)                |
| The pushed `AppState`, revisions and the absence of a per-screen query channel  | [`ipc.md`](../architecture/ipc.md)                          |
| Routes, params, NotFound                                                        | [`renderer-host.md`](../architecture/renderer-host.md)      |
| All values and the rules for using them                                         | [`DESIGN.md`](../design/DESIGN.md), values in `tokens.json` |
| Empty and error copy and tone                                                   | the plan's copy-and-tone sweep (M6)                         |
| The Dashboard's attention list and its link contract                            | [`dashboard-ux.md`](dashboard-ux.md)                        |
| Icon set and agent marks                                                        | [`icons.md`](../design/icons.md)                            |

Three things are already fixed and are not reopened here: plugins are read-only, so the section has no install, remove, enable or disable; selection is the route; and the search text, the agent facet and the scroll position are view state that nothing persists.

## Composition

```
sidebar (280px) │ list (600px, max 50%)              │ detail (fills)
                │ breadcrumb · Plugins · N plugins    │
                │ description                        │
                │ search · agent chips               │ detail card
                │ rows                               │
```

- **The split is the page, and the list column is the section header.** There is no page-header band above the split. The list column carries the breadcrumb, the title, the count, the read-only sentence, the search field and the agent chips; the detail fills the rest. The list header does not scroll with the rows.
- **The list is `size-list-wide` (600px), capped at half the split.** The wider token is the screenshot's column; the cap keeps the detail readable when the window narrows, so the split never collapses into a list and a sliver. It is fixed, not resizable: a divider would need a persisted preference this section does not have. Skills keeps `size-list` (352px); the two widths are separate roles, not a per-view invention.
- **The list and the detail scroll independently.** A long description in the detail never pushes the list header away.
- **The source strip is the one thing above the split.** It is persistent, not a toast, because an unreadable source must not read as "you have none of these"; it qualifies both panes and offers Reveal for the source that failed.
- **Selection is the route.** `/plugins` with no bundle is the placeholder detail; `/plugins/:agent/:name/:version?` is one bundle. The section never rewrites itself to the first row on load, because a stale deep link and a deliberate choice would then look identical.
- **The detail stays mounted while the filter narrows the list.** Typing or choosing an agent chip never changes the route and never blanks the pane the user is reading.
- **Row order is the scan's: agents in registry order, then normalised name, then path.** No sort control. One order means a row's position is not something to re-learn.
- **The list is flat, and the agent is not a heading.** Agent order groups the rows by convention, not by a drawn group header: the detail's `Source` row names the agent, and a chip narrows the list to one agent.
- **One row is one bundle Installation.** A bundle cached for four agents is four rows; the same name cached at two versions is two rows. Nothing merges them, because each row has its own path and its own Reveal.
- **The count is the rows the list holds**, including a Shadowed copy, which says it is not loaded. It is not a count of names and not a count of the filtered result.
- **The list is not paginated or virtualised in the MVP.** The scan's listing cap bounds the count; if a real home needs virtualisation, that is a performance ticket, not a composition change.

## The list header

Top to bottom: the breadcrumb `Inventory › Plugins`; the title `Plugins` and the `N plugins` count; the sentence `Plugin bundles from your coding agents. Read-only — Agent Hub never writes one.`; the search field; the agent chips.

- **The count sits beside the title**, not in a toolbar action cluster. It is the scan's row count, including a Shadowed row; the detail says when a copy is not loaded.
- **Freshness is said once, in the shell's sidebar footer.** `Scanned 2 minutes ago` is recomputed from `scan.completedAt`. Every row and every detail is as of that scan.
- **There is no primary action.** A read-only section has nothing to install, so the header carries no accent button and no `⋯`.
- **The header never scrolls.** The rows scroll beneath it, and the search field and chips stay reachable in every state.

## The list row

A row is a card: a square neutral glyph tile; the bundle's name in `base-medium`, its version in `small`/subtle and a status chip when one is due; the description in `small`/muted, clamped to two lines; the problem message clamped when the manifest could not be read; and a meta line with the contents summary and the path in `mono`/subtle. The selected row takes the accent tint.

- **The icon and the text are the link; Reveal is its sibling.** A link cannot contain a second control. The link opens the detail; the `Reveal` button opens the bundle's folder in Finder and never changes the route.
- **There is no chevron.** The row is the destination, and a chevron beside a second action would suggest two ways in.
- **A status chip appears only when something is wrong.** Detected is the ordinary state and shows no chip; Broken shows `Broken` with the warning triangle. Drifted cannot arise for a plugin, because no managed baseline exists for a kind Agent Hub never writes. Healthy is not a plugin status and is never drawn.
- **A Shadowed bundle is a row with a caption.** `Not loaded — the copy at <path> takes precedence` sits under the name when the scan holds the source that takes precedence; otherwise the caption falls back to `Not loaded — a later source holds this name`. It keeps its status and stays revealable: the cache really holds it, and its path is real.
- **The description is what the search also searches**, so it belongs in the row. A bundle with no description shows no description line — no placeholder, no dash.
- **Long descriptions clamp in the row and wrap whole in the detail.** The row keeps a stable height; the detail never truncates what the user opened it to read.
- **Long names truncate with an ellipsis and keep the chip.** Names are not ours to shorten, so the row never abbreviates one.
- **The contents summary is the list's one bundle fact.** It reads non-zero counts in display order: skills, commands, subagents, hooks, MCP servers. Zero kinds are omitted. A bundle with nothing inside, a manifest that could not be read and a summary-only source each say so in words; none renders as an empty row of chips.
- **The path is the last item on the meta line and truncates.** The detail prints it whole and offers Reveal beside it.
- **No agent marks in the rows.** The row is already ordered by agent, and a mark per row would read as decoration; the detail names the source once.

## The search field and agent chips

- **The search field sits in the list header**, full width, `size-control-xl` tall, `border-control` outline. `⌘F` focuses and selects it; `Esc` clears it and leaves the field.
- **Semantics are `scope.md`'s:** case-insensitive substring over the bundle's name and description, in memory, per keystroke. No FTS, no ranking, no fuzzy matching, no cross-kind search.
- **The chips narrow by agent, not by status.** `All` (the default), then one chip per agent that holds a row or whose plugin source degraded, in registry order. A chip carries the rows that would remain after the text filter, so it never promises a row the query hid.
- **An unreadable agent's chip carries `—`, not `0`.** Unknown is not empty: the scan did not read that folder, so a zero would be a claim it cannot make.
- **The two filters compose.** A row shows when it matches the text and the chip. Neither changes the route; if the selected bundle stops matching, the detail keeps rendering it. Silently clearing a selection mid-keystroke loses the user's place and makes the pane blink.
- **Two no-match rows, both inside the list.** The text filter says `No plugins match "<text>"` with `Clear the filter`; an agent chip with no rows says `No <agent> plugins.` with `Show all`. Neither is a hero empty state: the section is not empty, the query is.
- **The filter and the chip survive a rescan and a state change.** They are view state and die with the window.

## The detail pane

Order, top to bottom:

1. **Header** — a large neutral glyph tile; the name at `title-1`; the version in `small`/subtle when the manifest has one; a Broken chip at the top right; and, when the copy is not loaded, the `Not loaded — the copy at <path> takes precedence` caption (or the generic `a later source holds this name` when the scan does not hold that source). Then the description at `body`/muted, wrapped to a readable measure.
2. **Contents** — filled chips for the non-zero kinds, or the one sentence that explains why there are no counts. The detail spells the absence out where the row abbreviated it.
3. **A hairline**, then a Broken notice when the manifest could not be read: the problem's message in a left-bordered block, above the details. The chip says something is wrong; this says what.
4. **Plugin details** — a two-column block: `Source` (the agent's mark and name), `Path` (the whole path in `mono`, with a Reveal icon button beside it), `Last modified`, and `Version` when the manifest has one. The version is the same fact as the header's meta line; the block is where a reader looks for fields.
5. **Content preview** — an `Overview | plugin.json` toggle and a monospaced block with line numbers. `Overview` shows the bundle's name as a heading line and its description; `plugin.json` shows the three manifest fields the scan carries as JSON. The tab is view state and resets to `Overview` when the bundle changes.

- **No Healthy chip.** A plugin has no health summary of its own: there is one bundle, not several copies to reduce to a worst status, and Agent Hub does not manage it. The only chip is the condition that needs a person.
- **No `⋯` menu.** Reveal is the one action and it is on the pane; a menu with one item would hide it.
- **No install, remove, enable or disable.** The read-only fact is stated in the section's sentence, not through disabled-looking controls.
- **`Source` is the agent's mark and name, not the source id.** The real app draws the vendored trademark; the prototype stands in one Lucide glyph per agent. A mark is measured by its ink, never recoloured, and carries the agent's name in its accessible label ([`icons.md`](../design/icons.md)).
- **The path is never in the URL.** A path in a route is an invitation to deep-link to something that has moved; the route names the bundle, the path row names the copy, and a `source` query distinguishes two same-name copies from different sources.
- **`Last modified` is the newest file time in the bundle**, not the folder's own mtime, which does not move when a nested file changes. The renderer formats the scan's ISO value; it does not invent a relative time ([ADR-0015](../adr/0015-plugin-detail-reads-the-bundle.md)).
- **The preview is a projection, not the file's bytes.** The scan carries the manifest's name, version and description, never the manifest text. The `plugin.json` tab is those three fields rendered as JSON; it is not a claim to show every key the file holds. Carrying the file itself would put a manifest into every state push, and [`diagnostics.md`](../architecture/diagnostics.md) already refuses to log one.
- **The preview is raw, never rendered.** There is no Markdown renderer for content the app does not trust, and a plugin's manifest is written for an agent, not for this screen.
- **An empty bundle is not a broken one.** `noop` has a readable manifest and zero contents: the chips become `Nothing inside — no skills, commands, subagents, hooks or MCP servers.` and the manifest still previews. A Broken bundle says `Contents unknown — the manifest could not be read.` and has no preview. A summary-only source says `Contents not read — this agent's plugins have no bundle manifest.` and has no preview either.
- **A summary-only detail still has a path and a Reveal.** OpenCode's JS/TS modules are resources with a name and a location; the detail says so rather than showing empty fields.
- **A selected Shadowed copy reads its own detail**, with the caption naming the copy that takes precedence (or the generic caption when the scan does not hold that source). It is still a bundle on disk, and Reveal still opens it.
- **Long descriptions wrap whole.** The detail is the place the row's clamp is lifted; a description that runs past the fold scrolls with the pane.

## States

Seven of the eight canonical states apply. A write cannot happen here, so only state 8 is `N/A`; the filter, the unreadable source and the Broken bundle are all part of this screen.

| State                                              | What the list says                                                                                                  | What the detail says                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| A scan is running                                  | the list header; `Scanning…` and the current `agent · source` above the last scan's rows                            | the previous result stands                                     |
| No scan has finished                               | the list header with `0 plugins`; `No scan yet…` with `Rescan`                                                      | the placeholder                                                |
| No plugins found                                   | the list header with `0 plugins`; the empty state naming the plugin folders read, with `Rescan`                     | the placeholder                                                |
| No agents selected                                 | the list header with `0 plugins`; `No agents are selected…` with `Settings → Agents`                                | the placeholder                                                |
| The filter matches nothing                         | `No plugins match "<text>"` with `Clear the filter`, or `No <agent> plugins.` with `Show all`, inside the list      | unchanged                                                      |
| A source could not be read, or a kind is `partial` | a persistent strip above list and detail naming the agent and offering Reveal; an unreadable agent's chip reads `—` | unchanged                                                      |
| A Broken bundle is selected                        | the row keeps its Broken chip and problem                                                                           | the notice, the unknown-contents sentence, no manifest preview |
| A write fails                                      | —                                                                                                                   | `N/A`: plugins are read-only                                   |

- **The list header, search field and chips stay visible in every state.** A zero state sits under them; it is not the header's replacement. The count goes to `0` when the scan produced no rows.
- **"No agents selected", "no plugins found" and "no plugin folder was read" are three states.** The first is fixable in Settings, the second says the folders were read and held nothing, the third says no selected agent was available to read. Collapsing them would make one absence stand for another.
- **The unreadable-source strip is persistent, not a toast.** Absence must not read as "you have none of these"; a message that disappears teaches the user that the emptiness was real.
- **A stale selection is a detail state, not a list state.** A bundle that was open and is no longer in the last scan says `No longer in the last scan`, names the plugin, and offers `Clear selection`; the list shows what the scan did find.
- **No skeletons.** A scan of tens of bundles is quick, and skeleton rows would flash. The one animated thing is the indeterminate indicator, which the visual language permits for exactly this.
- **Copy is not decided here.** Each state states what it must communicate; the words land with the map's open copy-and-tone decision, using the glossary's avoided terms as the floor.

## Keyboard

| Key      | Where              | Effect                                                  |
| -------- | ------------------ | ------------------------------------------------------- |
| `⌘F`     | anywhere           | focus and select the search field                       |
| `Esc`    | search focused     | clear the search and the agent chip and leave the field |
| `Esc`    | list or detail     | clear the selection, returning to `/plugins`            |
| `Tab`    | list               | move through the search, the chips, each row and Reveal |
| `Return` | a focused row link | open that bundle's detail                               |

- **The row link and Reveal are separate tab stops.** Reveal is not folded into the link, and it does not shadow the row's own action.
- **Arrow keys are not a second selection model here.** The row is an ordinary link, as it is in the MCP table; the split's selection changes when a link is followed. The prototype draws the tab order and the two `Esc` behaviours rather than asserting a keyboard model it does not implement.
- **`Esc` is contextual and does exactly one thing.** It never both clears a filter and clears a selection.

## What the Dashboard may link to

A Broken plugin in the Dashboard's attention list links to the bundle's detail, `/plugins/<agent>/<normalised name>/<version>?source=<sourceId>`, with the version segment omitted when the manifest has none. The detail's path row is what distinguishes two cached copies that share a name and version; the URL names as much of the bundle as a route can, and never a filesystem path. The row's payload and the rest of the link shapes are [`dashboard-ux.md`](dashboard-ux.md)'s.

## Deferrals

| Deferred                                                           | Why not now                                                                               | Traced to                                                 |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Installing, removing, enabling or disabling a plugin               | Read-only is the MVP, and an enable flag is a write                                       | [`scope.md`](scope.md)                                    |
| A status filter chip, as Skills has                                | A plugin has one condition, Broken; the agent chip is the useful narrowing                | this document                                             |
| Sorting by name, version or modified time                          | One order, learned once                                                                   | this document                                             |
| A file-level contents list inside a bundle                         | The row and the detail count kinds; listing every file would make a plugin a tree         | [`adapters.md`](../architecture/adapters.md)              |
| Showing the manifest's unknown keys, or its raw bytes              | The scan carries three fields; the preview is a projection, not the file                  | [ADR-0015](../adr/0015-plugin-detail-reads-the-bundle.md) |
| Merging the same bundle across agents, or two versions of one name | Each copy has its own path, status and Reveal; a merge would hide which one is not loaded | [`discovery.md`](../architecture/discovery.md)            |
| A resizable list column, with its persisted width                  | A preference this section does not otherwise have                                         | —                                                         |
| Virtualising a very long list                                      | A performance question for a real home, not a composition change                          | #13                                                       |
| Filtering by plugin contents or by MCP server                      | Cross-kind search is deferred; the name and description are the row's text                | [`scope.md`](scope.md)                                    |

## The prototype

`docs/prototypes/screens/plugins/index.html`, served by `pnpm prototypes` at `/plugins/`. It is a standalone Vite page that imports the app's components through `@`, so it shows the code that ships rather than a copy of it. `pnpm prototypes:shots` writes every state in both themes to `test-results/prototypes/plugins/`; the PNGs are not committed.

A fixed bar above the window — prototype chrome, not the app — sets the seven applicable canonical states plus nine extras, toggles the theme and the rail, and records the no-op reveals. The extras are the three selection shapes, the empty bundle, the summary-only detail, the long description, the Partial source, the Shadowed copy and the no-available-agent state. Canonical 8 is the one `N/A`, and it is disabled rather than omitted: the page says why.

Nine fixtures, each proving one rule:

| Bundle                 | Proves                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `superpowers`          | the ordinary full bundle: manifest, description and 14 skills, 3 commands and 2 subagents  |
| `noop`                 | a readable manifest and nothing inside, told apart from Broken and from summary-only       |
| `store`                | a missing manifest: Broken, with the problem message and contents unknown                  |
| `vercel`               | a Codex cache bundle with one MCP server declared, and a path deeper than the row's window |
| `linear` 1.4.0         | the live version of a name the Codex cache holds twice                                     |
| `linear` 1.5.0-beta.1  | the second version, Shadowed by the first, with its own row and Reveal                     |
| `notifier.ts`          | OpenCode's summary-only module: a name and a location, with no manifest to preview         |
| `playwright`           | a Cursor local bundle, so the list's agent order is visible                                |
| `engineering-handbook` | a description long enough to clamp in the row and wrap across lines in the detail          |

Three honest gaps, marked in the page: `Reveal` is a no-op reported in the prototype bar; the agent marks are Lucide glyphs standing in for the vendored trademarks; and contents and `Last modified` are the scan facts [ADR-0015](../adr/0015-plugin-detail-reads-the-bundle.md) adds, not facts the current scan already carries. The manifest preview is the three manifest fields the scan does carry, drawn as JSON.

## Interaction tests this implies

The browse half lives in `test/unit/plugins-view.test.ts` once the split ships; #13 owns the sequence.

- `⌘F` focuses and selects the search field from anywhere in the section; `Esc` clears the search and the agent chip before it clears the selection.
- A search or an agent chip that hides the selected bundle leaves the detail pane and the route untouched.
- Each agent chip's count follows the search text, and an unreadable agent's chip reads `—` rather than `0`.
- The count beside the title is the scan's row count, including a Shadowed row, and does not change with the filter.
- A row's chip appears for Broken and for nothing else; a Detected bundle has no chip, and no plugin ever reads `Healthy`.
- `noop`, `store` and `notifier.ts` produce three different contents sentences, and only `noop` previews a manifest.
- A Shadowed row stays in the list, keeps its status, names the copy that takes precedence, and its detail says which copy is not loaded.
- A description long enough to clamp in the row wraps whole in the detail.
- Reveal is a button beside the row link, does not navigate, and names the bundle's own path.
- The preview tab resets to `Overview` when a different bundle is selected.
- A stale selection says `No longer in the last scan` and `Clear selection` returns to `/plugins`.
- Every Dashboard plugin href resolves to `/plugins/:agent/:name/:version?` and selects the bundle the row names.
