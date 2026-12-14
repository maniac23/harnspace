# The write path

How an install, a remove and a restore actually happen: the plan, the backup, the staging directory, the rename that commits, the verification that follows, and what a crash in the middle leaves behind. The backup's own format is [`backup-format.md`](backup-format.md).

Statuses and the managed baseline are defined in [`discovery.md`](discovery.md); sources and install targets in [`adapters.md`](adapters.md); vocabulary in [`GLOSSARY.md`](../../GLOSSARY.md).

## Scope

Owned here: the write plan, staging, the concurrency guard, the journal and its recovery, verification, per-operation sequences, restore, retention and the failure surfaces.

Owned elsewhere:

| Concern                                                   | Owner                          |
| --------------------------------------------------------- | ------------------------------ |
| Scan, statuses, drift, which source is the install target | [`discovery.md`](discovery.md) |
| Descriptor, codecs, capabilities, error taxonomy          | [`adapters.md`](adapters.md)   |
| Storing the journal and the managed records               | [`data.md`](data.md)           |
| Streaming write progress and errors to the renderer       | [`ipc.md`](ipc.md)             |
| Empty and error copy                                      | map's Not yet specified        |

## Five principles

1. **Plan, then execute the plan.** The thing shown in the preview is the thing executed. Execution never re-derives an operation.
2. **Back up before the rename commits.** A failed backup aborts the write with the target untouched; staging is a sibling, never the target.
3. **`rename` is the commit point for files.** A journal entry is the commit point for knowledge.
4. **Verify what was written** by reading it back; a mismatch undoes the write automatically.
5. **A crash leaves the old state or the new state.** Never a half-written directory, never an orphaned record.

## The write plan

```ts
type WritePlan = {
  kind: 'install' | 'remove' | 'restore'
  agentId: AgentId
  sourceId: string
  resourceName: string
  targetPath: string // resolved, absolute
  sourcePath?: string // install: the directory copied; restore: the verified backup's files/
  entries: readonly PlanEntry[] // sorted by path
  fileCount: number
  totalBytes: number
  targetStatus: InstallationStatus | 'absent' // as of the last scan
  otherReaders: readonly {
    agentId: AgentId
    sourceId: string
    availability: 'available' | 'potential'
  }[]
  conflicts: readonly Conflict[]
  warnings: readonly Warning[]
  expectedSourceHash?: string // install, restore: the tree the write verifies
  expectedTargetHash?: string // remove, restore: the tree being replaced or deleted
  backupId?: string // restore: the backup being restored
  // install: where the copy came from; remove: the managed record's Origin,
  // present only when Harnspace created the files
  origin?: { kind: 'local-path' | 'git-url'; path: string }
}

type PlanEntry = {
  path: string // relative to targetPath; '' is the tree root
  action: 'create' | 'replace' | 'delete'
  type: 'file' | 'dir' | 'symlink'
  mode: number // POSIX permission bits, preserved by the copy
  size?: number
  hash?: string
  symlinkTarget?: string // symlink: the link text, never its referent
}
```

A plan is deterministic and side-effect free: same inputs, same plan. Producing one reads the filesystem and nothing else — no staging, no backup, no journal. Rules:

- **Hashes are the authority.** `expectedSourceHash` is the tree hash of what will be copied or written back; `expectedTargetHash` is the tree hash of what will be replaced or deleted. Execution re-checks them at the last moment ([Q3](#concurrency)).
- **`targetStatus` is labelled as of the last scan** and the UI must say so, because a scan can be minutes old.
- **`conflicts` block.** A skill of the same name already in the target, a source whose `SKILL.md` the target agent's rules reject, an unstaged source, an escaping symlink, an unavailable agent, or a target that is not a writable agent's install source. A blocked plan has no execute step at all — cancel and Reveal in Finder are the only actions.
- **The target agent validates the source before it is hashed.** Once a picked folder or an Installation is known to be a directory, the plan reads its `SKILL.md` with that adapter's exported `SkillRules` — the same rules the scan uses. A missing or unreadable manifest, malformed YAML, a missing required field, or a folder-name mismatch where the agent requires one is one blocking `source-invalid` conflict, naming the agent and the rule. Nothing is copied: no backup, journal, stage directory or managed record.
- **`otherReaders` is one reader model for all three operations.** It is computed from descriptors, never from the scan's selection, so a deselected but installed agent still appears and an agent that was never scanned can still be named. It lists every other (agent, source) pair whose skill source reaches the path: directly, through a symlink, or because a `flat-or-nested` source reads every skill within its six-level nesting limit. Each reader is `available` when the agent's root directory exists, or `potential` when the descriptor points at the path but the root is absent; potential readers are named as such, never as current readers. A source that reaches the path through a symlink counts, because deleting the directory strands that link; removing the link itself counts only pairs that read that exact link, because its referent survives.
- **Caps apply at plan time**, using #4's limits: a tree over 5,000 files, or an individual file over the metadata cap, produces a warning or a conflict before anything is written.
- **An absent target directory is a warning, not a conflict.** When an agent's native skill source does not exist yet — `~/.config/opencode/skills` on a machine that has never had one — the plan carries `source-parent-absent` and the install creates the directory before staging. The preview says so, and the install proceeds; a target that exists is still `target-exists` and blocks.

## Sequences

All three operations are the same primitive: **a rename of the target**, plus whatever rename the operation needs around it.

| Operation | Target's old state                | Target's new state                                   |
| --------- | --------------------------------- | ---------------------------------------------------- |
| Install   | absent (a conflict if not)        | staged copy, verified                                |
| Remove    | present                           | absent, and the old target moved aside, then deleted |
| Restore   | present, absent, or anything else | staged copy of the backup, verified                  |

### Install

1. Plan: validate the source manifest against the target agent's rules, hash the source tree, check the target is absent, collect readers and conflicts.
2. Journal entry → `planned`.
3. Free-space estimate for the backup and the staged tree. Insufficient → abort, nothing touched.
4. Re-check the source hash, then capture the source into a backup with `phase: after` — the state the install creates — carrying the record the install will write. A stale source or a Detected skill in the way aborts; neither is captured.
5. Journal → `backed-up`.
6. Create the target's parent directory if it is absent (the plan's `source-parent-absent` warning), then copy the source into `.harnspace-stage-<id>` beside the target.
7. Journal → `staged`.
8. Re-check the source hash. Mismatch → abort and delete the stage directory.
9. `rename(stage, target)`. This is the commit point; the filesystem refuses to overwrite a non-empty directory.
10. Journal → `swapped`. Verify: re-read the target, recompute its tree hash, compare to the plan's.
11. Mismatch → the old state is absence, so remove the target. Match → write the managed record (`treeHash`, origin, `installedAt`) naming the backup.
12. Journal → `verified` → `committed`; delete the stage directory if any.

### Remove

1. Plan: hash the target, collect readers, and mark whether Harnspace created it by carrying the managed record's `origin` when one names the path.
2. Journal → `planned`; free-space check; backup the target; `backed-up`.
3. `rename(target, .harnspace-stage-<id>)` — a directory tree or a flat `.md` file is never deleted in place, so its disappearance is one atomic rename.
4. Journal → `swapped`. Verify the target is absent.
5. Delete every managed record that names the deleted path — the path is gone for each agent that shared it — and the baseline.
6. Journal → `verified` → `committed`; delete the stage path — a directory, or one file for a flat skill.

A symlinked Installation is the same sequence on the link: the plan names one `symlink` entry at the tree root, the backup holds the link text, and the rename moves and then deletes the link alone. The referent is never copied, renamed or deleted, so removing a link that shares a directory with three other agents leaves their copy exactly where it was.

Installing _from_ a linked Installation is the mirror case: the plan resolves the source link, so the copy, staleness check, backup and verification use the referent's tree and tree hash, while the target keeps the linked entry's own folder name. The new target is a real folder holding the referent's files, never a link. A link inside the referent that leaves its tree still blocks the plan with `escaping-symlink`, and the managed record's origin is the referent path.

A flat skill is the same sequence on one file. OpenCode's `<id>.md` has no directory, so the plan names one `file` entry at the tree root, the backup's `files/` is that file carrying its bytes and mode, and the rename moves and then deletes that one path. Nothing is staged inside a directory that never existed, and restore writes the same `.md` back byte for byte.

### Restore

Restore is an install whose source is a backup, plus a backup of what it replaces.

1. Verify the chosen backup: every entry's hash against its manifest. A corrupt backup aborts here, before the target is touched.
2. Plan against the current target, including paths that no longer exist (they are created), paths that have drifted since the backup (they are named in `warnings`), and the same available and potential readers the other operations report.
3. Journal → `planned`; free-space check; **back up the current state** with `phase: before`; `backed-up`.
4. Stage from the backup — copy whatever `files/` holds, a mirrored tree or the one flat file — `staged`; re-check the target hash; `rename(stage, target)`.
5. Verify as for install, then **rewrite the managed record from the backup's manifest** — tree hash, origin, timestamps — so the Installation returns to Managed rather than immediately Drifted.
6. `verified` → `committed`.

A backup's `phase` decides what restoring it does. An `after` backup — an install's copy of what it created — writes its files and rewrites the record it carries, so a freshly installed skill can be restored after a hand edit. A `before` backup of an absent target is the undo of a create and removes the target; every other `before` backup writes the tree it replaced.

The plan carries the outcome it derived from those facts rather than leaving the sheet to assume one: `outcome` is **removed** for a plain `before` backup of an absent target; every other restore writes files, and `previousRecord` decides whether the Installation returns as **Managed** or as **Detected**. The same detail carries the four preview categories — `createdPaths`, `replacedPaths`, `deletedPaths` and `unchangedPaths` — because the whole-tree swap rewrites unchanged files too, so a healthy tree is still listed rather than shown as `0 files`.

Restoring a backup taken by a `remove` is an install that keeps the old record's identity, because the manifest carries the record as it was. The same is true of an install's `after` backup, which carries the record the install created.

A target whose files cannot be read cannot be backed up first, so it is a blocked plan (`target-unreadable`) rather than a lossy restore. Failure to parse its content is not the same thing: a Broken-by-invalid Installation restores normally.

## Concurrency

The guard is a **hash re-check immediately before the rename**, not a timestamp comparison:

- install — re-hash the source; a change aborts and nothing is written;
- remove and restore — re-hash the current target; a change forces a fresh preview.

`mtime` and size are a cheap pre-filter that avoids re-hashing an unchanged tree; the hash decides. This is also what covers the stale-index hazard: the plan's "a skill of this name already exists" reads the last scan, which may be old, but `rename` onto a non-empty directory fails, so the worst case is a clear failure rather than data loss.

One write at a time, globally. A second request is **rejected** with "a write is in progress" rather than queued: multi-target installs are v2, and interleaving writes multiplies journal states for no MVP gain. The mutex is main-process state and does not survive a crash — the journal, not the mutex, is what makes the path safe.

## Staging

Staging is a sibling of the target — `<target parent>/.harnspace-stage-<id>` — because `rename` is only atomic within a filesystem, and an external or split volume would silently turn the commit into a copy. The path holds a directory for a tree and is itself the staged file for a flat skill. The cost is a temporary entry inside an agent's own directory, so two rules follow:

- the scan ignores any path containing `.harnspace-` — staged paths never appear as Installations;
- a backup never includes one, and rollback sweeps leftovers.

## The journal

One entry per write, stored in the `journal` table ([`data.md`](data.md#journal-retention)), never pruned while referenced:

```ts
type JournalEntry = {
  id: string
  operation: 'install' | 'remove' | 'restore'
  agentId: AgentId
  sourceId: string
  resourceName: string
  targetPath: string
  stagePath?: string
  backupId?: string
  expectedSourceHash?: string
  expectedTargetHash?: string
  readers?: readonly {
    agentId: AgentId
    sourceId: string
    availability: 'available' | 'potential'
  }[] // remove: every other reader of targetPath; absent reads as none
  state: 'planned' | 'backed-up' | 'staged' | 'swapped' | 'verified' | 'committed' | 'failed' | 'unresolved'
  createdAt: string
  updatedAt: string
  failure?: { step: string; code: string; message: string }
}
```

States advance monotonically and are written **before** the action they describe, so a crash never claims more progress than happened.

### Recovery at launch

| State found            | What was true                                                                                            | Action                                                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `planned`              | nothing written                                                                                          | mark `failed`                                                                                                                       |
| `backed-up`            | backup exists, target untouched                                                                          | delete the stage directory if any, mark `failed`                                                                                    |
| `staged`               | staged copy exists, target untouched — except a restore whose target hash moved, where the rename landed | delete the stage directory; roll that restore back from the backup, then mark `failed`                                              |
| `swapped`              | the rename happened, verification unknown                                                                | roll back from the backup — an install's old state is absence, so its target is removed — delete the stage directory, mark `failed` |
| `verified`             | files are correct and were read back                                                                     | **finish the bookkeeping**: write or delete the record, then `committed`                                                            |
| `committed`            | done                                                                                                     | nothing                                                                                                                             |
| `failed`, `unresolved` | already terminal                                                                                         | `unresolved` keeps its backup and is surfaced as needing attention                                                                  |

`verified` is the one state that rolls **forward**, and deliberately: the files have already been read back and hashed, so the only missing step is bookkeeping that can be derived from the journal. Rolling it back would discard a write that demonstrably succeeded. Every other non-terminal state rolls back.

Every action above writes `journal-recovery {journalId, from, to}` when it changes a row, so a launch's reconciliation is reconstructable from the log without the journal.

Recovery is also a surface, not only a log line. The launch keeps its results in `AppState.recoveries` and the Dashboard renders one neutral, dismissible notice per distinct action: rolled back, rolled forward, or unresolved. The notice is session-only — recovery has already advanced the journal, so a later launch finds nothing and shows nothing, and dismissing it silences it only for this launch. An empty array renders no notice; the app never claims a recovery that did not happen.

`unresolved` means the rollback itself failed — a disk error, permission revoked mid-write. It is not retried automatically: the Dashboard notice says the backup was kept, and a "needs attention" row names the backup with Reveal in Finder, alongside the other attention rows rather than replacing them. The scan on the next launch reports whatever is actually on disk.

## Failure surfaces

There is no activity feed, so a write failure has exactly three surfaces: the error shown at the moment of failure, the retained backup in `Settings → Backups`, and — if the failure left something behind — a condition in "needs attention" (#4). A failed plan surfaces nothing at all, because nothing happened.

An unreadable or unwritable path (TCC, `EACCES`) fails at the backup or the rename and degrades the same way; the app never asks for Full Disk Access, consistent with Setup's no-permission-prompt rule.

## Retention

Twenty backups, global, oldest pruned first, with the pruned count shown — `scope.md`'s rule. The count is `WriteOutcome`'s `pruned` and `AppState.backupsPruned`, because the follow-up scan's push normally closes the write sheet before that reply lands (`ipc.md`). Each deleted id is written once as `backup-pruned {backupId}`. Two exemptions keep the promise honest:

- **never prune an entry the journal references** — otherwise a crash could remove the backup its own rollback needs. A reference counts while the entry is still being settled, or is `unresolved`; a `committed` write's rollback is done.
- **never prune the newest backup of a path that is currently Drifted or Broken** — otherwise the UI offers a restore it cannot perform.

Deleting a backup by hand is permanent, confirmed, and allowed even when it is the last copy.

## Tests this path implies

Against a fixture home, no real agent directory reachable:

- a committed install is followed by a scan, and the target appears as Managed with its `after` backup listed;
- the sheet's committed state shows `Verified` with the truncated tree hash and a reveal for the full digest after an install or a writing restore; a remove or the undo of a create shows verified absence instead;
- a preview, each journal step, a commit, a failure and a recovery write their catalogue event, and no event carries a plan path or file content;
- a launch recovery writes one `journal-recovery` per row it settles, and a prune writes one `backup-pruned` per deleted id;
- a launch exposes one recovery summary per settled journal, renders one notice per distinct action with that action's copy, reports no summary on the next launch, and an unresolved result also adds an attention row naming its kept backup;
- a hand-edited Managed Installation is Drifted at the next scan, and restoring the install's own backup names the changed file and returns it to Managed;
- `kill -9` simulated at every journal state leaves either the old tree or the verified new tree, and the next launch reconciles to one of them. The harness names a state in `HARNSPACE_ABORT_AT`; the write writes a marker and stops itself there, and the test kills it with `SIGKILL`. Nothing in a shipped launch sets the variable.
- a source modified between plan and commit aborts with the target untouched;
- a source whose `SKILL.md` fails the target agent's rules is a blocking `source-invalid` plan, and no backup, journal entry, stage directory or managed record is created;
- an install into an absent native skill source warns `source-parent-absent`, creates the directory, and the follow-up scan reports the target as Managed;
- a `rename` onto an existing non-empty directory fails and nothing is lost;
- verification mismatch triggers automatic rollback from the backup;
- an `ENOSPC` during backup aborts before the target is touched;
- restore of a backup taken before a remove re-creates the Installation as Managed with the original record;
- restore over a Drifted Installation names the drifted files in `warnings` and, once confirmed, returns the Installation to Managed;
- a Broken Installation with a path removed restores from its backup, recreating that path;
- a remove of a symlinked skill deletes the link and leaves the target directory intact;
- installing from a linked Installation writes a real folder named after the link, holding the referent's files, and records the referent as the origin; the link itself remains;
- a remove of a flat OpenCode `.md` skill backs up that one file, and restore returns its exact bytes and mode;
- `kill -9` at every remove journal state leaves either the flat file or its absence, never a partial file;
- a restore of an absent-pre-state backup removes a flat file, and re-removing a restored file produces a fresh restorable backup;
- a format-1 tree backup still lists and restores after the format-version bump;
- a remove of a Detected Installation retains a backup that restores the tree, and deletes no record;
- a remove deletes every managed record over the deleted path, not only the removing pair's;
- a remove's journal names every other (agent, source) pair that reads the deleted path, with whether each is available or potential;
- install, remove and restore previews name the same readers for the same path, including a deselected but installed agent and an absent agent labelled potential;
- a shared directory and a symlinked source resolve to one reader pair each, not two;
- the restore preview and the committed restore sheet both render the readers sentence, and a delete-only restore warns that it deletes what readers load;
- a path present only in the target is listed as deleted and warned with `restore-deletes-path`, not `restore-file-drifted`;
- each executor outcome — Managed with a record, Detected without one, removed for an absent pre-state — drives the same outcome the plan detail derives, and the committed sheet says Managed, Detected or Installation removed accordingly;
- a restore preview lists created, replaced, deleted and unchanged-but-rewritten paths, caps each list at 200 with its true count, and a healthy unchanged tree still names the paths the swap rewrites;
- staging directories never appear in a scan result;
- a second concurrent write is rejected, not queued;
- pruning never removes a journal-referenced or last-known-good backup.
