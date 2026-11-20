# Finder junk is not part of a skill

Status: accepted

`.DS_Store` is inside real skill trees: at the root of `~/.agents/skills` and inside `hallmark`, one of 49 skills on this Mac. The tree hash covers relative paths and contents, and it is the only thing separating `Managed` from `Drifted`. So browsing a skill folder in Finder — which writes `.DS_Store` — would mark a Managed Installation Drifted with nobody having edited anything, and `.DS_Store` would appear in the 100-file list as if it were part of the skill.

A file the OS writes when a folder is looked at is not part of the resource. `.DS_Store` and `Thumbs.db` are therefore excluded from discovery, from a resource's file list, from the tree hash and from backups.

Only those two, not every dotfile. A skill can legitimately ship `.gitignore`, `.npmrc` or a `.github/` directory, and a blanket rule would make the hash ignore real content — the same drift problem with the sign flipped. The exclusion list is closed and small on purpose; adding to it later is an ADR.

## Considered options

- **Exclude every dotfile.** Simple rule, wrong meaning: hidden files are not all junk, and a skill's `.npmrc` is content the user installed.
- **Keep them in the list but out of the hash.** Drift is quiet, but the file list and the hash then describe different trees, and a backup's verification recomputes the hash over its own entries — so the backup would have to carry per-entry exclusions to stay consistent with the tree it copied.
- **Leave it.** The first Finder browse marks a Managed skill Drifted and the user is told they changed something they did not.

## Consequences

- `backup-format.md`'s entry set and `discovery.md`'s file list name the same two exclusions, so the managed baseline and a backup's `treeHash` still agree byte-for-byte.
- A restore does not recreate a `.DS_Store`. That is the one stated exception to "reproduces the tree as it was", and it is the only thing a restore deliberately drops.
- Drift means an edit. Opening a folder, sorting a Finder window or syncing through iCloud does not.
- A skill whose only change is a new `.DS_Store` stays `Managed`, so the attention list stays honest.
