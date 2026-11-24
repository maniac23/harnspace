# MCP servers: the cross-agent table and the drill-down

How the MCP Servers section presents five agents' entries as one name-keyed table, what one cell says, and what the drill-down and Copy as JSON contain. The prototype this document was agreed through is [`docs/prototypes/mcp`](../prototypes/mcp/index.html).

Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md); the entry's shape, transport derivation, enablement, masking and the snippet are [`mcp.md`](../architecture/mcp.md)'s; grouping by normalised name and shadowing are [`discovery.md`](../architecture/discovery.md)'s; the pushed state and the `mcp:copyJson` channel are [`ipc.md`](../architecture/ipc.md)'s; routes and their params are [`renderer-host.md`](../architecture/renderer-host.md)'s; every colour, type step, radius and duration is [`visual-language.md`](../design/visual-language.md)'s, with values in [`tokens.json`](../../src/tokens/tokens.json).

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
| Values, tokens and the ban on restating them                                         | [`visual-language.md`](../design/visual-language.md)                      |
| Empty and error copy and tone                                                        | the plan's copy-and-tone sweep (M6)                                       |
| Secrets handling beyond masking, connection testing, any write                       | [`scope.md`](scope.md)'s Out of scope, [`mcp.md`](../architecture/mcp.md) |

Three things are already fixed and are not reopened here: MCP is read-only, grouping is by trimmed case-insensitive name, and no server identity is persisted.

## Composition

```
toolbar (size-toolbar)
table or drill-down (fills, scrolls)
```

- **One screen, two routes.** `/mcp` is a full-width table and `/mcp/:name` is a drill-down page, not a split view. Five agent columns plus a name need the width, so a fixed-width list with a detail pane would squeeze the comparison the screen exists for. Selection is the route, so a name is addressable and the attention list's links land somewhere real.
- **The table is the section's only list.** There is no filter and no second grouping. `scope.md` gives filtering to Skills and defers search beyond it; a name-keyed table is already the index.
- **Row order is the normalised name, ascending.** No sort control. One order means a row's position is not something to re-learn.
- **The page scrolls as one column.** Neither route is virtualised or paginated; the scan's caps bound the count.

## The toolbar

Left to right: the title `MCP servers`; a spacer; the freshness note; a link to `Dashboard`.

- **Freshness is said once, here.** `Scanned 2 minutes ago` is derived from `scan.completedAt`. Every cell and snippet is as of that scan.
- **No count in the toolbar.** The table's rows are the count, and the empty state says zero outright.
- **No refresh button.** Rescan lives in Settings and the Dashboard's states; a second rescan affordance would need its own busy state.

## The table

Columns: `Server`, then one column per **selected** agent in registry order. A deselected agent contributes nothing to any count and appears nowhere, so its column does not exist.

| Column       | Content                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| `Server`     | The display name, the `N of 5 agents` meta line, and any Broken entry's problem as a caption under the name.  |
| Agent column | The transport (`stdio`, `http`, `sse`, `ws`, `unknown`) when present; `—` when absent; `Unknown` when unread. |

- **Row identity is the normalised name.** `GitHub`, `github` and `github ` collapse into one row because that is `discovery.md`'s grouping key. The display spelling is the first agent's in registry order, so the winning spelling is stable between scans.
- **Unmatched entries stand alone.** A name only one agent holds is a row; it is never paired with a different name by a guess.
- **At most one entry per agent per row.** An agent with the same name in two sources shows the higher-precedence source's entry; the shadowed copy is not drawn, because there is nothing to remove on a read-only kind and a second mark would only puzzle.
- **Three presence states are drawn differently.** `—` is absent; `Unknown` with `Could not read` is an agent whose MCP kind is `unavailable`, `unreadable` or `partial`, where "no entry" would be a claim the app cannot make; a transport is present. A dash must never stand where the app simply did not look.
- **Transport is the cell, not a decoration.** It is the comparison the screen exists for: `linear` with `ws` in Claude Code and `http` in Copilot is a visible disagreement, not an error.
- **A Broken entry is marked, not hidden.** The cell reads `Broken` with a triangle in `status-broken` and the transport as its caption; the row's name carries the entry's problem. The row still appears even when every one of its entries is Broken. This is also what the Dashboard's attention list links to.
- **A column whose source could not be read says so.** Its header carries `Unreadable` (or `Partial`) in `status-drifted`, and the strip above the table names the agent and offers `Reveal in Finder`. The strip is persistent, not a toast: absence must not read as "you have none of these".
- **A row is a link, not a control.** The name is the focusable link and clicking anywhere in the row opens `/mcp/<normalised name>`; there is no per-row action menu and no Reveal, because the drill-down owns the source-level Reveal.

## The drill-down

Order, top to bottom:

1. **Back link** — `‹ All servers`, returning to `/mcp`. The route is the selection, so the table and the drill-down are one navigation, not a history stack.
2. **Header** — the display name at `title-2`, a meta line `N of M agents configure this name · <normalised key>`, and one sentence: a name is a label, each entry is that agent's own, and no field-level difference is claimed. When only one agent holds the name the sentence says it stands alone.
3. **One panel per present agent**, in registry order.

A panel is:

- **Its header** — the agent's name, the transport, and enablement as `Enabled`, `Disabled` or `Enablement not read`. `unknown` is never rendered as `on`: only Codex and OpenCode keep the flag on the entry (`mcp.md`).
- **A Broken notice** when the entry is invalid — the problem in a left-bordered notice, above the fields, with the triangle. The panel still renders every field that was read.
- **A field list** — the entry's fields in the fixed order (`transport`, `rawType`, `enablement`, `command`, `args`, `cwd`, `url`, `env`, `envFile`, `headers`, `extra`), with **each agent's own spelling** as the label: Codex's `http_headers`, OpenCode's `environment`, `command[0]` and `command[1:]`, Cursor's `envFile`. Empty fields are omitted. A masked value shows `•••• <digest>` with a `hidden` tag; a reference shows verbatim; arrays and nested `extra` values are one line per field.
- **The JSON snippet**, under the field list when the adapter's `mcpView` capability is `snippet`, expanded: the normalised entry as JSON in the fixed order, with masked values as the wire's `{ "kind": "masked", "digest": "…" }`. This is the literal shape the app holds; the clipboard carries the same entry with `<hidden>` in place of a digest, so the screen never shows a representation the app cannot produce. An adapter without that capability gets neither the snippet nor Copy, and says so.
- **`Copy as JSON`** — per agent, in the panel header, when the adapter reports `mcpView: 'snippet'`. There is no copy-all and no copy-per-row: a row can span agents whose entries disagree, and one button that merged them would invent the identity the view refuses to have.
- **`Reveal`** — per panel, in the header. The source file is the only route to a real value (`mcp.md`), so the drill-down offers it rather than making the user find the config by hand.

An absent agent gets no panel. A Shadowed entry gets no panel: it is not the entry its agent loads, and the read-only screen has no action to offer for it.

**Copy as JSON** calls `mcp:copyJson({ agentId, name })`; main resolves the entry from the index and writes the clipboard. The text is one entry, two-space indented and newline-terminated, with every masked value as `<hidden>` (the clipboard gets the screen's mask, never the digest and never the literal) and references verbatim. On success the button's panel shows `Copied — values masked` until the next copy, a route change, or a short pause; `not-found` changes nothing and reports no success, never a fake badge. Main owns the clipboard because the renderer cannot reach it and no literal secret exists anywhere in the renderer.

## The attention link

A Broken MCP Installation in the Dashboard's attention list links to `/mcp/<normalised name>?agent=<agentId>&source=<sourceId>`, exactly as a skill links to its detail. The drill-down scrolls the named agent's panel into view and gives it a one-time `accent-tint` emphasis. The query is evidence, not state: it never filters the panels, and a stale query is ignored rather than turning the page into an error.

## Keyboard

| Key      | Where           | Effect                                                               |
| -------- | --------------- | -------------------------------------------------------------------- |
| `Tab`    | table           | Reaches each row's name link; that link is the row's one focus stop. |
| `Return` | table name link | Opens that row's drill-down.                                         |
| `Return` | `Copy as JSON`  | Copies that agent's entry.                                           |
| `Esc`    | drill-down      | Returns to `/mcp`.                                                   |
| `⌘[`     | drill-down      | Same as `Esc`; the back link is the visible affordance.              |

- **No filter and no arrow-key selection.** The table is small, and the Skills section owns the keyboard model for a list that filters. A row's name is an ordinary link with the shared focus ring; clicking the rest of the row is a mouse convenience, not a second control.
- **The back link and `Esc` replace rather than push.** The window has no back or forward affordance, so held keys must not fill a stack nobody can see.

## States

| State                                  | What the screen says                                                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| No scan has finished                   | `No scan has finished yet`, one sentence and `Rescan`; the drill-down says there is nothing to drill into.     |
| No agents selected                     | `No agents are selected`, one sentence pointing at `Settings → Agents`; no table.                              |
| Nothing configured                     | `No MCP servers found`, naming every configuration file the scan checked.                                      |
| One agent's kind is unreadable/partial | The table stands with that column `Unknown`; a persistent strip names the agent and offers `Reveal in Finder`. |
| A row holds an invalid entry           | Its cell reads `Broken` and the problem sits under the name; the row still opens.                              |
| Copy succeeds / fails                  | `Copied — values masked` in the panel; failure changes nothing and is logged.                                  |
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
| A filter, search, or sort control                                       | One name-keyed table; `scope.md` defers search beyond the Skills filter        | [`scope.md`](scope.md)             |
| Copy-all, or one row copied as one object                               | Would invent the server identity the view refuses to have                      | [`mcp.md`](../architecture/mcp.md) |
| Writing MCP config, enabling/disabling, connection testing              | Read-only kind in the MVP                                                      | [`mcp.md`](../architecture/mcp.md) |
| Project-scope MCP files (`.mcp.json`, `.vscode/mcp.json`, …)            | The MVP scans nothing below the home directory                                 | [`mcp.md`](../architecture/mcp.md) |
| A split view with a resizable list                                      | The table needs five agent columns; a resizable divider would persist a width  | this document                      |

## The prototype

[`docs/prototypes/mcp/index.html`](../prototypes/mcp/index.html), opened directly or over any static server. `node build.mjs` regenerates `tokens.css` from [`tokens.json`](../../src/tokens/tokens.json); no value is restated by hand. No framework, no build of the app, no screenshots in git.

A fixed bar at the top — part of the prototype, not the app — switches between the table and the drill-down and sets five environment states: Ready, No scan, No agents selected, Nothing configured, and One unreadable. The theme toggle is the visual language's. Clicking a row opens its drill-down; `Copy as JSON` reports the mask in the prototype bar, because a prototype owns no clipboard.

Six fixtures, each proving one rule:

| Server       | Proves                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------- |
| `GitHub`     | one name from four agents despite case and spelling; equal masked digests stay equal across agents       |
| `postgres`   | present but disabled (`Enabled`/`Disabled`), and an absent agent drawn as `—` rather than unknown        |
| `Sentry`     | Claude Code's `url` without `type` is `unknown` and Broken; Codex's same URL is `http` and healthy       |
| `linear`     | the same name with `ws` in one agent and `http` in another: a transport disagreement, not an error       |
| `Stripe`     | a single agent's entry stands alone; a masked `Authorization` header shows its digest                    |
| `filesystem` | Copilot's VS Code `servers` shape rejects `local`; the broken entry is still drawn and reaches attention |

One honest gap, marked in the page: `Reveal in Finder` is a no-op reported in the prototype bar, and a row's problem caption is illustrative copy rather than the renderer's problem map.

## Interaction tests this implies

Written against the renderer store and a fixture `AppState`, never by asserting IPC calls:

- `GitHub`, `github` and `github ` produce one row, whose display spelling is the first agent's in registry order.
- A name one agent holds produces a row with one present cell and four absent ones.
- An agent whose MCP kind is `unreadable` renders `Unknown` with `Could not read`, never `—`, and the strip names it and offers Reveal.
- A Broken entry's cell reads `Broken`, the row carries the problem, and the row still opens its drill-down.
- The drill-down renders one panel per present agent, in registry order, with the agent's own field labels and no panel for an absent or shadowed entry.
- The JSON snippet is two-space indented, in the fixed field order, and a masked value is `{ kind: 'masked', digest }`.
- `Copy as JSON` sends `{ agentId, name }`, and the text main writes is a one-entry map keyed by that agent's name, two-space indented, newline-terminated, with `<hidden>` for every masked value and references verbatim.
- A route name that matches no row renders NotFound.
