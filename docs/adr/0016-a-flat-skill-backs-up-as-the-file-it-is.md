# A flat skill backs up as the file it is

Status: accepted

OpenCode accepts a skill as a single `<id>.md` at its skills root, and [`adapters.md`](../architecture/adapters.md) promises Agent Hub reads, removes and restores it. The remove path could already hash and copy a tree, but not this case: every non-directory target was refused as `target-not-directory`, and the backup format assumed `files/` was always a directory. The audit called the dead end F-06.

The flat form is the same operation on one path, so it needs no second sequence. A regular-file target falls through the existing plan, backup, rename-aside, verification, rollback and restore steps; only the shapes that named a tree had to change:

- **The manifest carries a `layout` marker.** `tree` means `files/` is a mirrored tree; `file` means `files/` is the file itself. Without the marker a flat backup holding one file and an empty tree would be indistinguishable, so the marker is part of the format, not an inference from `entries`.
- **Format 2.** Adding the marker and letting `files/` be a file changes what an existing path means, so [`backup-format.md`](../architecture/backup-format.md) bumps `formatVersion` to 2. A version-1 manifest has no marker and reads as `tree`; a version-2 manifest without a usable one is unreadable, and a newer version stays `format-unknown`. Old backups keep listing and restoring.
- **The hash is the file's content hash.** `collectTree` already names a regular-file root at `""`, so the flat entry carries `mode`, `size` and the same `sha256` the tree walk would compute. The tree hash is unchanged: its canonical form already describes a one-entry tree.

The remove sequence is otherwise untouched: back up the file, `rename(target, .agent-hub-stage-<id>)`, verify the target is absent, delete the records naming the path, sweep. A `kill -9` at any journal state leaves either the original file or its absence, never a partial write, because a file rename is atomic like a directory rename. Restore stages the backed-up file and renames it into place; a `before` backup of an absent target restores by deleting the file.

Installs still always write a directory containing `SKILL.md`, so the flat form is read, removed and restored but never created.

## Considered options

- **Refuse flat removal and hide the action.** Contradicts `scope.md`'s promise to remove any Installation and the adapter document's flat form; a discoverable skill the user cannot remove is the audit's finding.
- **Wrap the file in a synthetic directory for backup and restore.** Invents a shape on disk, makes restore depend on unwrapping, and would copy a skill into a directory the agent did not have.
- **Give remove a second journal operation or a flat-state column.** The existing states describe exactly what happens to one path; a column would let two truths about the same rename drift.
- **Reuse `files/` as a directory and store the file inside it.** Every reader would need a rule to find the real path, and a restore could silently produce `<id>.md/SKILL.md`, which no agent loads.
- **Bump the format without reading version 1.** Would make every existing backup unusable, including the backups a failed write depends on.

## Consequences

- `copyTree` accepts a regular-file root, and `collectTree`, `treeHash`, `removeTree` and `rename` need no file-specific branch.
- `BackupSummary` gains `layout`, so `Settings → Backups` can say what a backup holds without reading its files.
- `planRemove` no longer has a `target-not-directory` conflict; a target that is neither file nor directory is `target-unreadable`.
- A flat skill's restore preview names one path: the file at `""` is created, replaced or deleted like any root.
- The format's version check stays meaningful: version 1 reads as tree, version 2 requires the marker, and a later version is refused rather than guessed.
