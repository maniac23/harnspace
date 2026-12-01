# Dashboard and Agents: what I have, and what is being read

The Dashboard answers "what do I have" in one push: counts per kind, availability of the
selected agents, and the conditions a person has to look at. The Agents
screen answers "what is being read": one card per agent, the paths the scanner will read, and
what the last scan made of them. Scan freshness is the shell's, in the sidebar footer and the
Agents header, and is not repeated here. A failed pass is the shell's too: a pinned banner above
the page header says `The last scan did not finish.` and `Counts below are from the scan before
it.`, with one `Rescan`. The last good rows stay on screen and in `scan`; the next successful
pass clears the banner and advances them. The prototype they were agreed through is
[`docs/prototypes/screens/dashboard`](../prototypes/screens/dashboard/index.html), served by
`pnpm prototypes`.

Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md); availability is the directory, not a
source, which [`adapters.md`](../architecture/adapters.md) owns; statuses and their precedence
are [`discovery.md`](../architecture/discovery.md)'s; the pushed state and what the renderer
derives from it are [`ipc.md`](../architecture/ipc.md)'s; routes and their params are
[`renderer-host.md`](../architecture/renderer-host.md)'s; every colour, type step and duration
is [`DESIGN.md`](../design/DESIGN.md)'s, with values in
[`tokens.json`](../../src/tokens/tokens.json).

## Scope

Owned here: the Dashboard's composition, the attention list's contents and link contract, the
Agents screen's composition, and the precedence that decides which absence each screen names.

Owned elsewhere, and not restated:

| Concern                                                          | Owner                                                  |
| ---------------------------------------------------------------- | ------------------------------------------------------ |
| Installation statuses, precedence, shadowing, name normalisation | [`discovery.md`](../architecture/discovery.md)         |
| Availability of an agent, and its descriptor paths               | [`adapters.md`](../architecture/adapters.md)           |
| The pushed `AppState`, revisions and scan progress               | [`ipc.md`](../architecture/ipc.md)                     |
| Routes, params, NotFound                                         | [`renderer-host.md`](../architecture/renderer-host.md) |
| Values, tokens and the ban on restating them                     | [`DESIGN.md`](../design/DESIGN.md)                     |
| Empty and error copy and tone                                    | the plan's copy-and-tone sweep (M6)                    |
| Skill detail and MCP drill-down                                  | #27, #28                                               |
| Plugin detail                                                    | [`plugins-ux.md`](plugins-ux.md)                       |

## The Dashboard

- **Three kind counts and an availability card.** Skills, plugins and MCP servers count
  Installations across the selected agents; the fourth card counts selected agents whose folders
  exist, from the live probe on `AppState.availability`, not from the last scan. A count is only
  shown as a known number — the notice says which absence it is when it is not.
- **Zeros carry a reason.** `No scan has finished yet`, `No agents are selected`, `The
selection changed and the next scan has not covered it yet`, and `None of the selected agents
were found` are four different facts. Showing `0` without the notice makes absence look like
  inventory.
- **Freshness is recomputed, not stamped.** The sidebar footer's `Scanned 2 minutes ago` is
  derived from `scan.completedAt` against a clock that ticks; a computed string with no clock
  would freeze until the next push. The Dashboard does not repeat it: how old the scan is
  belongs to the shell, not to the counts.
- **The attention list is renderer-derived.** Main computes the scan; the renderer decides what
  needs a person's eyes. It holds non-shadowed Installations whose status is Broken or Drifted,
  Broken first, with the problem message on a Broken row.
- **Every row names the Installation.** A row is not a status chip on a screen with no next
  step: it links to the screen that explains that Installation (below).
- **A launch recovery is a Dashboard notice, not a shell band.** When `AppState.recoveries` is
  non-empty, the Dashboard renders one neutral `Notice` per distinct action: rolled back
  (`Agent Hub restored the previous state from its backup.`), rolled forward
  (`Agent Hub finished it; the files were already verified.`) with the same `Verified` badge the
  write sheet shows, or unresolved (`Its backup is kept; open Backups to restore it.`). The notice
  is dismissible and session-only; the same launch's later state pushes never bring it back, and a
  clean launch renders nothing.
- **An unresolved recovery also joins "needs attention".** The row says `Unresolved`, names the
  operation, shows the kept backup and offers `Reveal backup`; it sits above scan conditions and
  is not suppressed by a no-scan, empty-selection or empty-inventory state. It is not a link to
  an Installation, because there is no Installation to explain, and recovery is not retried from
  here — `Open Backups` in the notice is the restore path.

## The Agents screen

- **One card per agent, in registry order.** Order is display order; no sorting control. A
  deselected agent stays on the card list and says `Not selected`, because its paths are still
  what the scanner would read.
- **Availability is a live fact.** The row carries `isAvailable: boolean | null`, read from the
  state's live folder probe; the label distinguishes `Not selected`, `Not scanned yet`,
  `Available` and `Not available`. `null` means the state carried no fact, never that a scan has
  not observed the agent. Selection and scan coverage never rewrite the availability fact.
- **Verification sits beside availability.** A `verified` adapter carries no label, because
  verified is the default and a badge on every card would be noise; an `unverified` adapter
  carries an `Unverified` pill and the descriptor's note saying what is unproven. Cursor is the
  only unverified adapter today: its loaded-skill list and a real `~/.cursor/mcp.json` have not
  been observed, so the screen must not present it as a proven peer of the other four.
- **Every card states its capability matrix.** Three entries — skills, plugins, MCP — each with
  the descriptor's `AGENT_CAPABILITY_LABELS` value (`Not read`, `Read only`, `Read and write`).
  The matrix is compact and above the per-kind sections; no screen may compute a capability from
  an agent id or a path.
- **Read-only is explained where the read-only action is missing.** A read-only kind keeps its
  paths and `Reveal` and adds the reason in place. For skills the reason names both
  consequences: the agent is absent from install targets, and its Installation cards have no
  `Remove…` option. That explanation lives on the card beside the matrix, not only in a
  Settings notice.
- **Every descriptor path is listed**, including paths for an agent the scan has never
  observed, with its role (`native` or `compat`) and its own `Reveal`. The screen is where a
  user learns what the app will read before trusting it.
- **An unreadable kind degrades that kind alone.** The error sits inside the card, names the
  kind's source and offers `Reveal in Finder` for that source — not for the agent's first path.
  `Unreadable` is unknown, not empty: the count beside it is what the scan could read, not a
  claim that the agent has none of that kind.
- **Counts are the last scan's, per kind.** They do not reset when the selection changes; only
  a count without a covering scan is unknown.

## States, in precedence order

The first matching row is the state; a later one never overrides an earlier one.

| #   | State              | When                                                             | Dashboard says                                            | Agents shows                         |
| --- | ------------------ | ---------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------ |
| 1   | No scan            | `state.scan` is `null`                                           | notice naming the missing scan; availability still stands | cards; live availability labels      |
| 2   | No agents selected | selection is empty                                               | notice naming Settings → Agents                           | zero-state, `Not selected` labels    |
| 3   | Some available     | at least one selected agent's folder exists                      | counts and availability stand; no notice                  | cards; `some` is not a zero-state    |
| 4   | Awaiting scan      | no selected folder exists, and one has no live availability fact | notice; availability counts only the facts present        | zero-state, `Not scanned yet` labels |
| 5   | None available     | every selected agent has a live fact, and none is available      | notice naming the folders and `Rescan`                    | zero-state, `Not available` labels   |

- **Unknown is not unavailable.** `null` means the state carried no live fact for that agent, not
  that a scan has yet to observe it. Main probes every registry agent on every composition, so a
  missing fact is a contract gap; the renderer keeps it unknown rather than asserting a fact
  about the directory.
- **State 3 wins over state 4.** A state with one selected folder known and another fact
  missing has real availability to show; hiding it behind an "awaiting" notice would throw away
  the part that is known.
- **A failed pass changes no row above.** It is not a sixth state and it never empties a count:
  the shell banner names the failure, while these rows still describe the last successful scan.
- **A recovery row survives every state above.** It describes this launch, not the scan, so it
  renders beside the state's notice and above the installation rows; none suppresses the other.

## The attention list's link contract

Each row carries `agentId`, `sourceId`, kind, normalised name and path; a plugin row
also carries the manifest version when it has one, because one name can hold two
cached versions. The href names the Installation, never an opaque id and never a
filesystem path:

| Kind   | Href                                                       | Destination         |
| ------ | ---------------------------------------------------------- | ------------------- |
| Skill  | `/skills/<normalised name>?agent=<id>&source=<id>`         | skill detail, #27   |
| MCP    | `/mcp/<normalised name>?agent=<id>&source=<id>`            | MCP drill-down, #28 |
| Plugin | `/plugins/<agent>/<normalised name>/<version>?source=<id>` | plugin detail       |

Screens that have not shipped resolve to NotFound, so a stale link leaves evidence. The routes
this build registers, and the pending ones above, are one constant in
[`routes.ts`](../../src/renderer/src/routes.ts); the test that each row matches one of them is
[`renderer-host.md`](../architecture/renderer-host.md) test 4. A plugin's version segment is
omitted when its manifest has none, and `source` names the Source that held the bundle when an
agent has more than one plugin source.

## Deferrals

| Deferred                                                | Why not now                                          | Traced to                                    |
| ------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------- |
| Grouping or collapsing the attention list               | One list until a real home shows the need            | —                                            |
| A condition model beyond Broken and Drifted in the list | The rest need the detail view that explains them     | #27                                          |
| Per-agent status marks on the Dashboard                 | The Agents screen owns per-agent detail              | this document                                |
| A "last scan" history or trend                          | Nothing persists scans; the app is a snapshot of now | [`data.md`](../architecture/data.md)         |
| Revealing a path that does not exist                    | Finder's own error is the honest answer              | [`adapters.md`](../architecture/adapters.md) |

## Interaction tests this implies

Written when the screens existed; the derive matrix is `test/unit/agents-derive.test.ts` and the
Dashboard's own rendering is `test/unit/dashboard-view.test.ts`.

- Availability is `null`, and the label `Not scanned yet`, only for a selected agent the state
  carried no live fact for — never `Not available` and never a `none-available` notice.
- Changing the selection does not rewrite the counts of an agent the last scan observed.
- A deselected agent keeps its card, its paths and its last counts, and reads `Not selected`.
- A verified adapter shows no unverified label, and Cursor shows `Unverified` with the note naming
  its unobserved loaded-skill list and `~/.cursor/mcp.json`.
- Every card's matrix states the descriptor's capability for skills, plugins and MCP, and a
  read-only skills row says the agent is absent from install targets and has no `Remove…` option.
- The sidebar footer's freshness line advances while the window is open, with no new push.
- A failed pass leaves the last counts visible, mounts one shell banner with `Rescan`, and the
  next successful push clears the banner without a route change.
- A Dashboard kind card keeps the count the scan read, labels the kind `Unreadable` or
  `Partial`, names the failed source and marks no other kind.
- An unreadable kind's Reveal names the source the scan failed to read, not the group's first
  path.
- Every attention href matches a route in `renderer-host.md`'s table or a pending entry in
  `routes.ts`.
- A launch with a rolled-back, rolled-forward or unresolved recovery renders one neutral notice
  with that action's copy; a clean launch renders none. A rolled-forward notice carries the
  `Verified` badge; the other actions do not.
- Dismissing a recovery notice leaves it dismissed across state pushes in the same launch, and a
  route remount does not resurrect it.
- An unresolved recovery adds its "needs attention" row before any scan, and its Reveal targets
  the backup id the state named.
