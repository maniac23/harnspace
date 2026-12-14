# The scan

What one scan does: which directories it reads, how a resource found through a compatibility directory is attributed, what makes two things "the same", and what comes back. The contract this operates on — descriptor, sources, codecs, capabilities, errors — is in [`adapters.md`](adapters.md); vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md).

## Scope

Owned here: the scan algorithm, attribution, identity and shadowing, drift detection, the result shape, caps and determinism.

Owned elsewhere:

| Concern                                                                  | Owner                        |
| ------------------------------------------------------------------------ | ---------------------------- |
| Descriptor, sources, codec interface, error codes, capability vocabulary | [`adapters.md`](adapters.md) |
| Preview, backup, atomic write, verify, restore                           | #5                           |
| Persisting the result, managed records, reset-index semantics            | [`data.md`](data.md)         |
| Streaming progress and the result to the renderer                        | [`ipc.md`](ipc.md)           |
| MCP entry shape, normalisation, masking, snippet and Copy as JSON        | [`mcp.md`](mcp.md)           |

## What one scan is

A scan is **one full pass**, not an incremental one: it reads every selected agent's every source, and its result replaces the previous observation wholesale. A file that vanished between scans cannot linger in the result, because nothing carries over.

It is a **pure function** of three inputs — the filesystem, the selection, and the managed baseline — which returns a `ScanResult` and touches nothing else. No database writes, no IPC, no cache. A separate importer ([`data.md`](data.md)) persists the result. That is what makes the whole thing testable against a fixture home: point the home root at a fixture, call the scan, assert the result.

Each scan carries a monotonic `generation`; the importer rejects a result older than the one it holds, so a slow scan cannot overwrite a newer truth.

**Cancellation discards the result.** A cancelled scan returns nothing rather than a partial set — a half-scan that looked complete would be worse than no scan at all. Checkpoints are between sources and between capped listing batches, never mid-file.

**There is no filesystem watcher in the MVP.** Scans run at launch once Setup has completed, and on demand; every status is as of the last scan, and the UI says so. Drift is only observable at scan time anyway, so a watcher would buy latency rather than knowledge.

## Availability is not a scan result

Availability answers one question: does any of an agent's `rootPath` entries exist? It is a live filesystem fact, probed at every state composition from the same pure descriptor-root predicate the scan uses ([`availability.ts`](../../src/main/adapters/availability.ts)). It is never remembered from the last scan, because no observation is not evidence of absence.

That distinction is what lets Setup disclose before it reads. Before Setup completes, main runs no launch scan: `scan` stays `null`, while `AppState.availability` already names every registry agent as available or not. Setup's first step can then list the folders and the fourth step performs the first full pass. A root that cannot be inspected is not a permission prompt or an error dialog; the probe answers false, the agent is not available, and the interface says so.

A scan repeats the same predicate for its selected agents before reading their sources. A scan observation is therefore evidence about the resources inside an available root, not the source of the availability label. A selected agent whose resources the last scan did not cover can have unknown counts; its availability is still known from the live probe.

## The algorithm

1. Resolve the home root; take the selection and the managed baseline.
2. For each selected agent, in registry order:
   1. `available` = any of its `rootPath` entries exists. Unavailable agents stop here: they appear in the result with no installations, but their sources are not read.
   2. For each source, in descriptor order: resolve its path. Absent → skipped silently. Unreadable → a `source-unreadable` problem for that (agent, kind), and the source contributes nothing.
   3. Read the source through its codec, subject to the caps below. Each **unique (resolved path, slice) pair is read once per scan**, memoised, so four agents sharing `~/.agents/skills` cause one directory walk, and the two OpenCode MCP sources that read one config file through different slices are two extractions from one read rather than two reads.
3. **Attribute** — after every read has finished, not as each returns. For each selected (agent, source) pair, every resource the source yielded becomes an Installation at the grain **(agent, source, path)**, carrying the source's `role`. This is the step that turns one directory into several Installations, and doing it as a post-pass is what stops read-completion order from deciding precedence.
4. **Shadow** — per (agent, kind), group installations by normalised name, order by source precedence (descriptor order, later wins), and mark every group member but the last `shadowedBy: <sourceId>`.
5. **Status** — a resource with a `resource-broken` problem is `Broken`. Otherwise, match the (agent, resolved path) pair against the baseline: no match means `Detected`; a match whose recomputed tree hash equals the stored one is `Managed`; a match that differs is `Drifted`. Status precedence is **Broken > Drifted > Managed/Detected**.
6. Sort deterministically and assemble the result with counters.

## Attribution

An Installation is never "a resource in an agent's directory". It is a resource **for** one agent, arrived at **through** one source. That is why the neutral directory needs no special case:

| Directory              | Installed by | Installations produced                                                                             |
| ---------------------- | ------------ | -------------------------------------------------------------------------------------------------- |
| `~/.agents/skills/foo` | Codex        | Codex/native, OpenCode/compat, Cursor/compat, Copilot/compat — up to four agents, one set of files |
| `~/.claude/skills/bar` | Claude Code  | Claude Code/native, OpenCode/compat, Cursor/compat, Copilot/compat                                 |

Selection is **per (agent, source)**, never per path. Deselecting Cursor suppresses Cursor's attributions only: Codex still reads `~/.agents/skills`, and Cursor's installations disappear from the result entirely — so they cannot leak into a count, which is what "a deselected agent contributes nothing" means. Re-enabling needs a rescan and no restart.

Attribution is also why the read memo cannot be a result cache: the same parsed resource backs four Installation rows, and each row names its own route.

## Identity: four relations, not one

"Duplicate" hides four different questions. They are answered separately and only one of them merges anything.

| Relation         | Test                                         | Consequence                                                                                                                                            |
| ---------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Same files**   | resolved path equality                       | One resource, many Installations. The compatibility fan-out above. Nothing merges                                                                      |
| **Same skill**   | normalised name, within one (agent, kind)    | Precedence: the later source wins, the earlier copy is shadowed                                                                                        |
| **Same content** | equal tree hash                              | Evidence only — a hint in the detail pane ("identical to the Claude Code copy"). Never merges, never reorders                                          |
| **Shadowed**     | a recorded Installation that lost precedence | Described in its owning detail; excluded from skill and MCP counts, while a plugin list keeps it as its own row because each bundle is a separate path |

**Name normalisation** is the grouping key used by Skills and by the install preview: the name is NFC-normalised, trimmed, and casefolded before comparison, because macOS stores decomposed Unicode and agents disagree about case. The display spelling is the winner's, per agent, and the first agent in registry order wins across agents. Adapter-specific ids — OpenCode's path-derived ones — are never keys.

**A linked entry is read through.** A skill entry that is a link to a folder — a `skill-dir` top-level entry, or a folder link or linked `.md` file in OpenCode's `flat-or-nested` source — is read wherever it points, at any depth. Its Installation keeps the link's own path and its tree hash is the link text, but its status comes from the files at the referent, and its card shows `path → target`; a skill reached through a linked folder shows the referent path it really sits at. A top-level link that resolves nowhere is a Broken row under `unresolvable-symlink` carrying no files and the intended target as its text; a dead link inside a skill breaks that skill. Following links _inside_ a skill stops at the directory the skill really sits in: a link that leaves it is `escaping-symlink`, so the same skill read directly and read through a link agrees. There is no new status, no new filter, and a link is never merged with its referent.

The only hashing the scan performs is for managed baselines and for a name that has more than one copy on disk. A content-equality hint is computed for that handful of Installations, never across a whole scan, because the renderer cannot read the filesystem and the detail pane still has to compare them.

## Managed state and drift

`Managed` and `Drifted` describe a relationship between disk and a record; neither is visible on the filesystem alone. The scan therefore takes the baseline as an argument — minimum `{ path, agentId, treeHash }` — and the rest of the managed record (`installedAt`, origin, the backup that made it) belongs to #5 and [`data.md`](data.md). The baseline may carry `installedAt` and `origin`; a matched Managed or Drifted Installation then reports them as `managed`, which is the only place the detail pane learns where the copy came from.

- **Matching ignores the source id.** A managed installation is matched by (agent, resolved path), so a descriptor change cannot orphan a record.
- **The tree hash covers relative paths, file contents and symlink targets**, not modes or timestamps. `.DS_Store` and `Thumbs.db` are not part of a resource: they are excluded from the entry set, from a resource's file list and from discovery, so browsing a skill in Finder cannot make it Drifted ([ADR-0010](../adr/0010-finder-junk-is-not-part-of-a-skill.md)). The exact canonicalisation is in [`backup-format.md`](backup-format.md#the-tree-hash) and must be reproduced identically here, since the baseline and the backup describe the same tree. It is recomputed for managed installations and for the copies of a name that has more than one; hashing every skill on every scan would spend the whole 3-second budget for nothing.
- **Broken outranks Drifted.** A hand-edited `SKILL.md` that no longer parses is the state the user must act on.
- **A vanished path is gone, not drifted.** The managed path produces no Installation; the importer reconciles the removal ([`data.md`](data.md)).

**Reset versus deletion.** Resetting the index clears derived data and preserves managed records, so statuses survive it. Deleting the database file destroys the baseline with it, and every Installation degrades to `Detected` on the next launch — recoverable only by reinstalling. That is a documented cost of the baseline being an input, not a derived fact, and the reset action must be shaped so the cheaper operation is the one the UI offers.

## Conditions, and what "needs attention" means

Four statuses describe an Installation. Attention is broader than status: it lists **conditions**, so a problem that leaves a status unchanged can still demand action.

| Condition                         | Status     | Why it matters                                                                                                           |
| --------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| `Broken`                          | Broken     | unreadable or invalid files                                                                                              |
| `Drifted`                         | Drifted    | a managed install changed on disk                                                                                        |
| **Shadowed managed installation** | `Managed`  | files unchanged, install intact, but a higher-precedence source now holds the same name — the agent loads the other copy |
| source unreadable                 | —          | that agent's kind is unknown, not empty                                                                                  |
| `too-large`, `truncated-listing`  | Broken / — | something was deliberately not read                                                                                      |

The shadowed case is the sharp one: nothing on disk changed, so no status moves, and without a condition the user would never learn their install stopped mattering.

## The result

```ts
type ScanResult = {
  generation: number
  startedAt: string
  completedAt: string
  agents: readonly AgentObservation[] // selected agents, registry order
  resources: readonly ParsedResource[] // unique, keyed by resolved path
  installations: readonly Installation[] // (agent, source, path), sorted
  problems: readonly Problem[]
  counters: ScanCounters
}

type AgentObservation = {
  agentId: AgentId
  available: boolean
  kinds: Record<ResourceKind, 'ok' | 'empty' | 'unavailable' | 'unreadable' | 'partial'>
  counts: Record<ResourceKind, number>
}

type Installation = {
  agentId: AgentId
  sourceId: string
  role: 'native' | 'compat'
  kind: ResourceKind
  name: string
  resourcePath: string
  resolvedPath: string
  status: 'detected' | 'managed' | 'drifted' | 'broken'
  shadowedBy?: string
  problem?: Problem
  managed?: { installedAt: string; origin: string }
}

type ScanCounters = {
  filesRead: number
  sourcesRead: number
  sourcesAbsent: number
  sourcesUnreadable: number
  installationsProduced: number
  shadowed: number
}
```

Resources are parsed **once** and shared: frontmatter, description and file list live on `ParsedResource`, and an Installation points at it by `resourcePath`. Four agents over one directory produce four rows and one parsed resource. A resource that failed to parse still appears, so its Broken Installation has something to point at.

`ParsedResource.files` carries each file's display path and size, because the detail pane prints both and the renderer cannot stat the tree. `frontmatter` carries the top-level keys and their display values verbatim, including keys the app does not know. `treeHash` is present only where the content hint needs it: a skill name with more than one copy on disk.

A plugin whose manifest and own content were read also carries `bundle`: counts of the contents it really holds and the newest file time the walk saw ([`adapters.md`](adapters.md), [ADR-0015](../adr/0015-plugin-detail-reads-the-bundle.md)). A manifest that could not be read, or a bundle the cap stopped, leaves `bundle` absent, so the detail says contents are unknown rather than zero. OpenCode's modules are summary detail and carry neither a manifest nor a bundle.

A deselected agent appears nowhere in the result. `Settings → Agents` renders from the registry, which is why selection costs no restart.

**Ordering** is explicit everywhere: agents by registry order, sources by descriptor order, installations by (agentId, kind, name, resolvedPath), resources by resolvedPath. Two scans of an unchanged home differ only in generation, timestamps and counters, which lets fixture tests assert whole results and makes the import idempotent.

**Progress** is emitted per (agent, source) — `{ generation, agentId, sourceId, index, total }` — and streamed as [`ipc.md`](ipc.md) specifies, so Setup can show per-agent progress as `scope.md` requires.

## Caps

| Cap                            | Value  | On hit                                                                                                       |
| ------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------ |
| Entries listed from one source | 10,000 | `truncated-listing` for that source; the kind is `partial`                                                   |
| Files in one installation      | 5,000  | the installation is listed, its hash is skipped, a plugin's `bundle` is omitted, `too-large` on the resource |

Both exist so that a vendored skill with an absurd tree cannot turn a scan into a hang. They are starting values, and hitting them is visible rather than silent.

## Tests this model implies

Against a fixture home, `HOME` overridden (`HARNSPACE_HOME`; [ADR-0007](../adr/0007-fixture-home-is-harnspace-home.md)), asserting whole results:

- one install in `~/.agents/skills` yields exactly the installations expected for each selected agent, with the right roles and statuses, and one parsed resource;
- deselecting an agent removes its installations and changes no other agent's rows;
- precedence follows descriptor order, not read-completion order (asserted by a fixture where the lower-precedence source is read later);
- the shadowed copy is recorded with `shadowedBy`, excluded from skill and MCP counts, still removable when it is a skill, and its owning detail names the path of the copy that takes precedence;
- a plugin list keeps a shadowed bundle as its own counted row, captioned with the path of the copy that takes precedence;
- a managed install whose file changes is Drifted; whose `SKILL.md` breaks is Broken; whose directory is deleted produces no installation;
- a top-level link to a folder outside the source yields an Installation with the referent's files, Detected, keeping the link's path and reporting its target;
- a top-level link whose target is missing, and one that loops, are Broken under `unresolvable-symlink` and carry no files; a dead link inside a skill breaks that skill;
- a skill fetched through a link and the same skill read directly report `escaping-symlink` for an inner link that leaves the referent, and a nested folder link and linked flat `.md` file are read by OpenCode's own source;
- a plugin bundle's contents come from the folders and MCP declaration on disk, not from its manifest; a bundle over the file cap carries no `bundle`, and two scans of an unchanged bundle report the same counts and modified time;
- resetting the index preserves statuses; deleting the database degrades them to Detected;
- a `.DS_Store` written into a Managed skill after the scan, and no other change, leaves it Managed on the next scan, and a `.DS_Store` created before the scan never appears in the resource's file list;
- two scans of an unchanged home are identical apart from generation, timestamps and counters;
- availability is known from the descriptor roots before a scan exists, and creating or removing a root changes the answer without a scan;
- an agent with no completed scan observation still reports availability from the live probe, never from the missing observation;
- a cancelled scan returns no result at all.
