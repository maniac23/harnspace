# MCP servers: the cross-agent table and the drill-down

How the MCP Servers section presents five agents' entries as one name-keyed table, what one cell says, and what the drill-down and Copy as JSON contain. The prototype this document was agreed through is [`docs/prototypes/screens/mcp`](../prototypes/screens/mcp/index.html).

Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md); the entry's shape, transport derivation, enablement, masking and the snippet are [`mcp.md`](../architecture/mcp.md)'s; grouping by normalised name and shadowing are [`discovery.md`](../architecture/discovery.md)'s; the pushed state and the `mcp:copyJson` channel are [`ipc.md`](../architecture/ipc.md)'s; routes and their params are [`renderer-host.md`](../architecture/renderer-host.md)'s; every colour, type step, radius and duration is [`DESIGN.md`](../design/DESIGN.md)'s, with values in [`tokens.json`](../../src/tokens/tokens.json).

## Scope

Owned here: the section's composition, the table's columns and cells, how presence and transport read, the drill-down's per-agent panels, Copy as JSON's affordance and feedback, the keyboard model, and the states this section must have.

Owned elsewhere, and not restated:

| Concern                                                                              | Owner                                                                     |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Entry fields, per-agent normalisation, transport rules, enablement, masking, snippet | [`mcp.md`](../architecture/mcp.md)                                        |
| Name normalisation, shadowing, precedence, `entry-invalid` as a `resource-broken`    | [`discovery.md`](../architecture/discovery.md)                            |
| `AppState`, the `mcp:copyJson` request, clipboard as a main-side effect              | [`ipc.md`](../architecture/ipc.md)                                        |
| `/mcp` and `/mcp/:name`, the `:name` param, NotFound                                 | [`renderer-host.md`](../architecture/renderer-host.md)                    |
| Attention rows and the link contract                                                 | [`dashboard-ux.md`](dashboard-ux.md)                                      |
| Values, tokens and the ban on restating them                                         | [`DESIGN.md`](../design/DESIGN.md)                                        |
| Empty and error copy and tone                                                        | the plan's copy-and-tone sweep (M6)                                       |
| Secrets handling beyond masking, connection testing, any write                       | [`scope.md`](scope.md)'s Out of scope, [`mcp.md`](../architecture/mcp.md) |

Three things are already fixed and are not reopened here: MCP is read-only, grouping is by trimmed case-insensitive name, and no server identity is persisted.

## Composition

```
page header (the shell's, ADR 0014)
filter (SearchField)
table or drill-down (fills, scrolls)
```

- **One screen, two routes.** `/mcp` is a full-width table and `/mcp/:name` is a drill-down page, not a split view. Five agent columns plus a name need the width, so a fixed-width list with a detail pane would squeeze the comparison the screen exists for. Selection is the route, so a name is addressable and the attention list's links land somewhere real.
- **The table is the section's only list.** A text filter narrows it by name; filtering hides rows and never rewrites a cell. There is no second grouping and no sort control. `scope.md` defers search elsewhere, but the acceptance for this screen asks for filtering, and the cost is one field beside the table, not a toolbar.
- **Row order is the normalised name, ascending.** No sort control. One order means a row's position is not something to re-learn.
- **The page scrolls as one column.** Neither route is virtualised or paginated; the scan's caps bound the count.

## The page header

The shell's page header, per ADR 0014: the `Inventory › MCP servers` breadcrumb, the `MCP servers` title at title-1, and one sentence under it. Its local actions are the screen's only controls: freshness, `Rescan` and `Open Dashboard`.

- **Freshness is said once, in the header.** `Scanned 2 minutes ago` is derived from `scan.completedAt`; every cell and snippet is as of that scan. The pill turns neutral when there is no completed scan to describe.
- **The table's rows are the count.** No count control, and no count in the header; the empty state says zero outright.
- **Rescan sits beside freshness.** It starts the app's one scan, so its busy state is the scan's: the button disables while a scan runs rather than growing a second local state.
- **Open Dashboard returns to the overview.** The Dashboard is where the attention list lives; this table is the detail behind one of its rows.

The shell's sidebar footer does not exist yet; when it does, it can take freshness and Rescan without changing their words.

## The table

Columns: `Server`, then one column per **selected** agent in registry order, then `Status`. A deselected agent contributes nothing to any count and appears nowhere, so its column does not exist.

| Column       | Content                                                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Server`     | The display name, the `N of 5 agents` meta line, and any Broken entry's problem as a caption under the name.                                                                    |
| Agent column | The transport (`stdio`, `http`, `sse`, `ws`, `unknown`) when present; `—` when absent; `Unknown` when unread.                                                                   |
| `Status`     | `Healthy` when every entry in the row was read and valid; `Broken` when any entry has a problem; `—` while any selected agent's MCP kind is unavailable, unreadable or partial. |

- **Row identity is the normalised name.** `GitHub`, `github` and `github ` collapse into one row because that is `discovery.md`'s grouping key. The display spelling is the first agent's in registry order, so the winning spelling is stable between scans.
- **Unmatched entries stand alone.** A name only one agent holds is a row; it is never paired with a different name by a guess.
- **At most one entry per agent per row.** An agent with the same name in two sources shows the higher-precedence source's entry; the shadowed copy is not a second cell, because there is nothing to remove on a read-only kind and a second mark would only puzzle. The drill-down names the hidden copy and both paths on the panel that hides it.
- **Three presence states are drawn differently.** `—` is absent; `Unknown` is an agent whose MCP kind is `unavailable`, `unreadable` or `partial`, where "no entry" would be a claim the app cannot make; a transport is present. The column header and the one strip name the unread condition, not every cell. A dash must never stand where the app simply did not look.
- **Transport is the cell, not a decoration.** It is the comparison the screen exists for: `linear` with `ws` in Claude Code and `http` in Copilot is a visible disagreement, not an error.
- **Status is a summary, never a verdict.** `Healthy` says every entry in the row was read and valid, not that the server answers. While any selected agent's MCP kind is `unavailable`, `unreadable` or `partial` (the cells that read `Unknown`), an otherwise-clean row leaves the cell empty with an `sr-only` explanation, because "Healthy" would overclaim; a row holding a Broken entry still says `Broken`.
- **A Broken entry is marked, not hidden.** The cell reads `Broken` with a triangle in `status-broken` and the transport as its caption; the row's name carries the entry's problem. The row still appears even when every one of its entries is Broken. This is also what the Dashboard's attention list links to.
- **A column whose source could not be read says so.** Its header carries `Unreadable` (or `Partial`) in `status-drifted`, and the strip above the table names the agent and offers `Reveal in Finder`. The strip is persistent, not a toast: absence must not read as "you have none of these".
- **A small legend stands beside the filter.** It spells out that a transport is shown, `—` means not configured, and `Unknown` means the cell was not read; it restates the rules rather than becoming a second source of truth.
- **The agent header is one line.** The mark plus a short spelling (`Claude`, `Codex`, `OpenCode`, `Cursor`, `Copilot`) keeps five columns aligned; the full name (`Copilot in VS Code`) is the cell's accessible name and tooltip.
- **A row is a link, not a control.** The name is the focusable link and clicking anywhere in the row opens `/mcp/<normalised name>`; there is no per-row action menu and no Reveal, because the drill-down owns the source-level Reveal.

## The drill-down

Order, top to bottom:

1. **Back link** — `‹ All servers`, returning to `/mcp`. The route is the selection, so the table and the drill-down are one navigation, not a history stack.
2. **Header** — the shell's page header with the display name at `title-1`, a meta line `N of M agents configure this name · <normalised key>`, and one sentence: a name is a label, each entry is that agent's own, and no field-level difference is claimed. When only one agent holds the name the sentence says it stands alone.
3. **One panel per present agent**, in registry order.

A panel is:

- **Its header** — the agent's name, the transport, and enablement as `Enabled`, `Disabled` or `Enablement not read`. `unknown` is never rendered as `on`: only Codex and OpenCode keep the flag on the entry (`mcp.md`).
- **A Broken notice** when the entry is invalid — the problem in a `Notice` with the broken tone, above the fields, with the triangle. The panel still renders every field that was read.
- **A field list** — the entry's fields in the fixed order (`transport`, `rawType`, `enablement`, `command`, `args`, `cwd`, `url`, `env`, `envFile`, `headers`, `extra`), with **each agent's own spelling** as the label: Codex's `http_headers`, OpenCode's `environment`, `command[0]` and `command[1:]`, Cursor's `envFile`. Empty fields are omitted. A masked value shows `•••• <digest>` with a `hidden` tag; a reference shows verbatim; arrays and nested `extra` values are one line per field.
- **A mask note** above the fields when any value is masked: environment and header values are hidden, arguments and URLs are shown, and Copy keeps them hidden.
- **The JSON snippet**, under the field list when the adapter's `mcpView` capability is `snippet`, expanded, with a note that it is a normalised view rather than a file to paste: the normalised entry as JSON in the fixed order, with masked values as the wire's `{ "kind": "masked", "digest": "…" }`. This is the literal shape the app holds; the clipboard carries the same entry with `<hidden>` in place of a digest, so the screen never shows a representation the app cannot produce. An adapter without that capability gets neither the snippet nor Copy, and says so.
- **`Copy as JSON`** — per agent, in the panel header, when the adapter reports `mcpView: 'snippet'`. There is no copy-all and no copy-per-row: a row can span agents whose entries disagree, and one button that merged them would invent the identity the view refuses to have.
- **`Reveal`** — per panel, in the header. The source file is the only route to a real value (`mcp.md`), so the drill-down offers it rather than making the user find the config by hand.

An absent agent gets no panel. A Shadowed entry gets no panel of its own: it is not the entry its agent loads, and the read-only screen has no action to offer for it. The panel that hides it names it instead — `Not loaded — the copy at <path> takes precedence over <this copy's path>` — so the precedence is visible without inventing a second control surface. When the scan does not hold the source that takes precedence, the caption falls back to `Not loaded — a later source holds this name`, followed by `This copy is at <path>`. Skills and plugins use the same fallback without the extra path sentence.

**Copy as JSON** calls `mcp:copyJson({ agentId, name })`; main resolves the entry from the index and writes the clipboard. The text is one entry, two-space indented and newline-terminated, with every masked value as `<hidden>` (the clipboard gets the screen's mask, never the digest and never the literal) and references verbatim. On success the button's panel shows `Copied — values masked` until the next copy, a route change, or a short pause; `not-found` or a clipboard failure reports `Copy failed — nothing was written to the clipboard` inline in that panel and changes nothing, never a fake success. Main owns the clipboard because the renderer cannot reach it and no literal secret exists anywhere in the renderer.

## The attention link

A Broken MCP Installation in the Dashboard's attention list links to `/mcp/<normalised name>?agent=<agentId>&source=<sourceId>`, exactly as a skill links to its detail. The drill-down scrolls the named agent's panel into view and gives it a one-time `accent-tint` emphasis. The query is evidence, not state: it never filters the panels, and a stale query is ignored rather than turning the page into an error.

## Keyboard

| Key      | Where                  | Effect                                                               |
| -------- | ---------------------- | -------------------------------------------------------------------- |
| `⌘F`     | table                  | Focuses and selects the filter's text.                               |
| `Tab`    | table                  | Reaches each row's name link; that link is the row's one focus stop. |
| `Return` | table name link        | Opens that row's drill-down.                                         |
| `Esc`    | table, filter has text | Clears the filter.                                                   |
| `Return` | `Copy as JSON`         | Copies that agent's entry.                                           |
| `Esc`    | drill-down             | Returns to `/mcp`.                                                   |
| `⌘[`     | drill-down             | Same as `Esc`; the back link is the visible affordance.              |

- **The filter is text, not selection.** It hides rows by name; arrow keys never move a selection, and the no-match row is not a selectable item. A row's name is an ordinary link with the shared focus ring; clicking the rest of the row is a mouse convenience, not a second control.
- **The back link and `Esc` replace rather than push.** The window has no back or forward affordance, so held keys must not fill a stack nobody can see.

## States

| State                                  | What the screen says                                                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| A scan is running                      | `Scanning…` and the table from the last completed scan; no spinner, and the old numbers stay honest.           |
| No scan has finished                   | `No scan has finished yet`, one sentence and `Rescan`; the drill-down says there is nothing to drill into.     |
| No agents selected                     | `No agents are selected`, one sentence pointing at `Settings → Agents`; no table.                              |
| Nothing configured                     | `No MCP servers found`, naming every configuration file the scan checked.                                      |
| The filter matches nothing             | `No servers match “…”`, one sentence that cells keep their meaning, and a clear action; no rows.               |
| One agent's kind is unreadable/partial | The table stands with that column `Unknown`; a persistent strip names the agent and offers `Reveal in Finder`. |
| A row holds an invalid entry           | Its cell reads `Broken` and the problem sits under the name; the row still opens.                              |
| Copy succeeds / fails                  | `Copied — values masked` in the panel; failure is reported inline and changes nothing.                         |
| A name in the route matches no row     | NotFound, the same screen an unknown path lands on.                                                            |

- **No skeletons and no spinner.** A scan of tens of entries is quick; the one animated thing the app has is the scan's indeterminate indicator, which belongs to Settings and the Dashboard.
- **"No agents selected" is not "nothing configured".** One is fixable in Settings, the other is a fact about the files.
- **The words are the prototype's, not the final copy.** Each state says what it must communicate; the map's open copy-and-tone decision owns the final strings, using the glossary's avoided terms as the floor.

## Deferrals

| Deferred                                                                | Why not now                                                                    | Traced to                          |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------- |
| Field-level difference highlighting, "args differ", key counts          | Masked values and no persisted identity make same/different claims unsupported | [`mcp.md`](../architecture/mcp.md) |
| Enablement from adjacent files (Claude Code projects, Copilot settings) | Project-scope state in a home-scope view; deferred post-MVP                    | [`mcp.md`](../architecture/mcp.md) |
| Resolving interpolation, reading `envFile`, any secrets management      | A viewing surface; `scope.md` rules secrets handling out                       | [`scope.md`](scope.md)             |
| A sort control                                                          | Row order is the normalised name; a second order is not worth relearning       | this document                      |
| Copy-all, or one row copied as one object                               | Would invent the server identity the view refuses to have                      | [`mcp.md`](../architecture/mcp.md) |
| Writing MCP config, enabling/disabling, connection testing              | Read-only kind in the MVP                                                      | [`mcp.md`](../architecture/mcp.md) |
| Project-scope MCP files (`.mcp.json`, `.vscode/mcp.json`, …)            | The MVP scans nothing below the home directory                                 | [`mcp.md`](../architecture/mcp.md) |
| A split view with a resizable list                                      | The table needs five agent columns; a resizable divider would persist a width  | this document                      |

## The prototype

[`docs/prototypes/screens/mcp/index.html`](../prototypes/screens/mcp/index.html), served by `pnpm prototypes` from the repo root. It is a standalone Vite page that imports the shipping components through the `@` alias and reads tokens generated from [`tokens.json`](../../src/tokens/tokens.json); no value is restated by hand. `pnpm prototypes:shots` writes screenshots under `test-results/prototypes/mcp`; they are not committed.

A fixed bar at the top — part of the prototype, not the app — reaches the eight canonical states and this screen's extras. MCP is read-only, so only the write state is `N/A`; the filter is real, so the filter-empty state is drawn. The theme toggle and the rail toggle are the shell's, per [`DESIGN.md`](../design/DESIGN.md) and [ADR 0014](../adr/0014-shell-chrome-rail-header-drag.md). Clicking a row opens its drill-down; `Copy as JSON` reports success or failure in the panel, including the failure the audit asked to see.

Six fixtures, each proving one rule:

| Server       | Proves                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------- |
| `GitHub`     | one name from four agents despite case and spelling; equal masked digests stay equal across agents       |
| `postgres`   | present but disabled (`Enabled`/`Disabled`), and an absent agent drawn as `—` rather than unknown        |
| `Sentry`     | Claude Code's `url` without `type` is `unknown` and Broken; Codex's same URL is `http` and healthy       |
| `linear`     | the same name with `ws` in one agent and `http` in another: a transport disagreement, not an error       |
| `Stripe`     | a single agent's entry stands alone; a masked `Authorization` header shows its digest                    |
| `filesystem` | Copilot's VS Code `servers` shape rejects `local`; the broken entry is still drawn and reaches attention |

One honest gap, marked in the page: `Reveal in Finder` is a title-only no-op in this prototype, and a row's problem caption is illustrative copy rather than the renderer's problem map.

## Interaction tests this implies

Written against the renderer store and a fixture `AppState`, never by asserting IPC calls:

- `GitHub`, `github` and `github ` produce one row, whose display spelling is the first agent's in registry order.
- A name one agent holds produces a row with one present cell and four absent ones.
- An agent whose MCP kind is `unreadable` renders `Unknown` in its cells, never `—`; the column header says `Unreadable`, and one strip names the agent and offers Reveal.
- A Broken entry's cell reads `Broken`, the row carries the problem, and the row still opens its drill-down.
- The drill-down renders one panel per present agent, in registry order, with the agent's own field labels and no panel for an absent entry; a shadowed same-agent copy is named inside the winning panel with both paths.
- The JSON snippet is two-space indented, in the fixed field order, and a masked value is `{ kind: 'masked', digest }`.
- The `Status` column says `Healthy` for a clean row, `Broken` when any entry has a problem, and leaves `—` with an explanation while a selected source is unread.
- `Copy as JSON` sends `{ agentId, name }`, and the text main writes is a one-entry map keyed by that agent's name, two-space indented, newline-terminated, with `<hidden>` for every masked value and references verbatim.
- A route name that matches no row renders NotFound.
