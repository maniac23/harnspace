# Backup format

The on-disk shape of a Backup: one directory per write, a manifest, and a byte-for-byte mirror of the tree the backup describes. This is the one artifact that outlives the code that wrote it — a backup on a user's disk must stay readable after the write path changes — so it is versioned and specified separately from [`write-path.md`](write-path.md).

## Location

```
~/Library/Application Support/Agent Hub/backups/
  <backupId>/            # time-sortable id, e.g. bkp_01JAXK9W3M8RZ5YQ2N4C7T
    manifest.json
    files/
      <target tree mirrored at its relative paths>
```

For a flat skill — OpenCode's one `<id>.md` file — `files` is that file, not a directory:

```
  <backupId>/
    manifest.json
    files                  # the file itself, bytes and mode
```

`layout` in the manifest says which shape `files` is, so a flat backup is never mistaken for an empty tree. An in-progress backup lives at `backups/.tmp-<backupId>/` and is `rename`d into place when complete, so a crash cannot leave a half-written backup that looks valid. **The manifest is written last**, and its presence is the definition of a complete backup. A `.tmp-` directory found at launch is deleted.

Backups are **copies**, never moves: the target is untouched until the write's own rename.

## The manifest

```json
{
  "formatVersion": 2,
  "id": "bkp_01JAXK9W3M8RZ5YQ2N4C7T",
  "createdAt": "2026-11-11T09:41:12Z",
  "operation": "remove",
  "agentId": "codex",
  "sourceId": "skills-native",
  "resourceName": "deploy",
  "targetPath": "~/.agents/skills/deploy",
  "targetExisted": true,
  "status": "detected",
  "phase": "before",
  "layout": "tree",
  "treeHash": "sha256:9f2c…",
  "fileCount": 7,
  "totalBytes": 18422,
  "entries": [
    { "path": "", "type": "dir", "mode": 493 },
    { "path": "SKILL.md", "type": "file", "size": 1204, "mode": 420, "hash": "sha256:41ab…" },
    { "path": "reference.md", "type": "file", "size": 6018, "mode": 420, "hash": "sha256:7d90…" },
    { "path": "scripts/run.sh", "type": "file", "size": 312, "mode": 493, "hash": "sha256:c3f1…" },
    { "path": "scripts", "type": "dir", "mode": 493 }
  ],
  "previousRecord": {
    "origin": { "kind": "local-path", "path": "~/Developer/skills/deploy" },
    "installedAt": "2026-11-03T14:02:00Z",
    "treeHash": "sha256:1c77…"
  }
}
```

A flat skill's backup sets `"layout": "file"`, and `entries` is exactly one file at the root:

```json
{ "path": "", "type": "file", "size": 1204, "mode": 420, "hash": "sha256:41ab…" }
```

| Field                                 | Meaning                                                                                                                                                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `formatVersion`                       | integer; readers accept a version `≤` their own and **refuse** a higher one rather than guessing                                                                                                   |
| `id`                                  | the backup's identity and its directory name; time-sortable, so retention is a lexicographic sort                                                                                                  |
| `operation`                           | what the write was doing when this was taken: `install`, `remove`, `restore`                                                                                                                       |
| `agentId`, `sourceId`, `resourceName` | the Installation this backup belongs to, as it was                                                                                                                                                 |
| `targetPath`                          | home-relative, because a backup should survive a home directory moving; a path outside home is stored absolute and flagged                                                                         |
| `targetExisted`                       | the target's state before the write; false for an install, which always creates one                                                                                                                |
| `status`                              | the Installation's status the backup represents: `managed` for an install's `after` phase, the pre-write status for a `before` phase                                                               |
| `phase`                               | `before` for a remove or restore — a copy of what the write replaces; `after` for an install — a copy of what the write creates. Absent in older manifests, which read as `before`                 |
| `layout`                              | `tree` when `files/` is a mirrored tree; `file` when a flat skill's single file is `files` itself. Absent in version-1 manifests, which read as `tree`                                             |
| `treeHash`                            | the tree hash of what was copied, canonicalised below                                                                                                                                              |
| `entries`                             | every file, directory and symlink except `.DS_Store` and `Thumbs.db`, **sorted by `path` in byte order**, with `""` naming the target root                                                         |
| `previousRecord`                      | the managed record the backup restores: a `remove` or `restore` captures the record it displaces, an `after` install backup the record it creates, so restoring rewrites identity as well as files |

A `before` backup of an absent target — the undo of an install written by older builds — holds an empty tree. An install's `after` backup holds the tree the install created even though `targetExisted` is false. For a user restore, the phase decides whether the files are written or the target removed; rollback to a write's pre-write state still follows `targetExisted`, because an install's pre-write state is absence. When a restore writes files, `previousRecord` decides what the Installation becomes: present, it is written back and the Installation is Managed; absent, no record is written and the files return as Detected. A `before` backup of an absent target removes every managed record over the path, so the Installation is gone rather than Detected.

`mode` is the POSIX permission bits as an integer; `size` is bytes; `hash` is `sha256:<hex>` of the file's contents. A symlink entry carries `symlinkTarget` instead of `hash` and `size`.

## Fidelity

Preserved: **bytes**, **POSIX permission bits** (executable bits included), and **symlink structure** (the link, never its referent). A restore reproduces the tree as it was, not a re-creation of it — with one stated exception: a `.DS_Store` or `Thumbs.db` was never copied, so a restore does not recreate one.

A target that is itself a symlink — a symlinked Installation — is backed up as that link at the tree root (`entries[0].path === ""`, `type === "symlink"`). No referent is read or copied, so a remove of the link is reversible without ever touching the directory it pointed at. The link text is preserved verbatim, relative links included; inside `files/` it is the recorded text, interpreted against `targetPath` rather than the backup's own directory, so it may dangle there without making the backup unsound.

A flat skill is backed up as the file itself: `layout` is `file`, `files` is a regular file, and the single entry at `""` carries its mode, size and hash. Bytes and mode round-trip exactly, so a restore returns the same `.md` a remove deleted. No directory is created around it, because installs never write the flat form and a restore must not turn one into a tree.

Not preserved, and said so rather than implied: timestamps (`mtime`, `atime`), extended attributes including macOS quarantine flags and resource forks, ACLs beyond the mode bits, hardlink identity (copies become independent files), and owner/group beyond what the restoring user already has.

Deferred, not dropped: `scope.md` defers _policy_ on symlinks, executable bits, nested `.git` and large assets inside a skill. That defers what Agent Hub refuses to copy — it does not license a lossy backup.

## The tree hash

The same function is the managed baseline in [`discovery.md`](discovery.md), so it must be reproducible byte-for-byte by both:

```
treeHash = "sha256:" + hex(sha256(
  for each entry, sorted by path in byte order:
    type + "\0" + path + "\0" + (hash | symlinkTarget) + "\n"
))
```

- `type` is `file`, `dir` or `symlink`; paths are relative, `/`-separated, UTF-8, with `""` for the root.
- `dir` entries contribute an empty third field — which is why empty directories are recorded, and why a directory appearing or vanishing changes the hash.
- `.DS_Store` and `Thumbs.db` are not entries at all, in a backup or in the managed baseline, so the same content hashes the same on both sides ([ADR-0010](../adr/0010-finder-junk-is-not-part-of-a-skill.md)).
- **Modes and timestamps are not part of the hash.** A `chmod` alone does not make an Installation Drifted; that is deliberate, because agents do not read modes and macOS rewrites them freely.

## Reading a backup

Verification happens **before** anything is written, at three levels:

1. manifest parses, `formatVersion` is understood, and `layout` agrees with what the entries describe;
2. every entry exists in `files/` with the declared size and type — a flat backup's one entry is at `""` and describes `files` itself;
3. every file's `sha256` matches, and the recomputed tree hash equals `treeHash`.

Any failure marks the backup **unusable**: it is listed as such in `Settings → Backups`, offers only Delete and Reveal, and no restore can be attempted from it. There is no partial restore.

The list draws before verification: `usable` there means level one — the manifest parses and its `formatVersion` is understood — because verifying every tree on every state push would make the list the most expensive thing in the app. Levels two and three run when a restore is previewed, and a backup that fails them becomes a blocked preview rather than a write. A directory whose manifest is absent or unparseable is still listed, with its id and no identity: hiding it would leave something the user can see in Finder but cannot delete here.

## Retention and deletion

Twenty backups, global, oldest pruned first, with the count shown. Exemptions live in [`write-path.md`](write-path.md): a backup referenced by the journal, and the newest backup of a path that is currently Drifted or Broken, are never pruned. Deleting by hand is permanent, confirmed, and permitted even when it removes the last copy — the manifest and the mirrored tree go together, so there is never a manifest without files.

## Versioning

`formatVersion` starts at 1. A reader accepts only versions it understands. A format change that is additive does not bump the version; one that changes an existing field's meaning does, and the old reader refuses rather than misinterpreting an old backup. `phase` was added this way: a manifest without it reads as `before`.

Version 2 adds `layout` and the possibility that `files` is a file rather than a directory, so a version-1 manifest — which has no marker — reads as `tree`, and a version-2 manifest without a usable `layout` is unreadable rather than guessed. Version-1 tree backups remain readable by the version-2 code. The file on disk is never rewritten in place, because a backup is written once and read later.
