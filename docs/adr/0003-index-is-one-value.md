# Store the scan result as one value, not as entity tables

Status: accepted

SQLite holds the index, and the index is one row: `last_scan`, carrying the whole `ScanResult` as a JSON value that each scan replaces wholesale. Agents, sources, resources, installations, problems and backups get no tables — agents and sources are code in the adapter registry, and a backup's manifest on disk is its own index. The database is therefore three durable tables plus one derived row: `managed_installation`, `journal`, `app_meta` and `last_scan`. The scan result is the one thing SQLite stores without being able to rebuild it, and it is the one thing nothing queries: filtering is in memory, there is no full-text search, and no screen has a query channel. Normalised installation rows would buy joins nobody runs, a second representation of a wire type that already has a Zod schema, and a migration for every field added to a skill's detail pane.

## Considered options

- **Five entity tables mirroring the glossary.** The obvious reading of "five entities" and the shape Drizzle expects. Rejected: every read of it is a full read that the renderer already performs on a value it holds in memory, so the tables would be a slower, lossier copy of `ScanResult` — and a new field on `Installation` would cost a migration and a row-mapping layer.
- **Normalised installations with JSON only for file lists.** The half-measure: keeps "the index" looking like a database while the interesting columns are still opaque. Rejected because it pays the migration cost of the first option and keeps none of the simplicity of this one.
- **No persistence: rescan at launch.** One fewer table and no schema at all. Rejected by scope.md's launch budget — "interactive Dashboard with real counts in ≤ 2s with a warm index" presumes a warm index exists.
- **A separate file for the index, or `localStorage` in the renderer.** Keeps the database free of derived data. Rejected: two stores, two write paths, and the index would live in the process the design treats as untrusted, which is precisely what `ipc.md` refuses to do with a plan.

## Consequences

- Clearing the index is one `DELETE` from one table, and the managed record survives it, which is what `Settings → Reset index` promises.
- There are no joins, no secondary indexes and no mapping layer for derived data. The wire type is the storage type, parsed on read by the same schema the renderer parses, so the index cannot silently drift from the contract.
- A schema change to a domain type — a new field on a skill's detail pane — needs no migration. Migrations exist only for the three durable tables.
- "The database is disposable" is now false and must not be restated. The index is disposable; the managed record, the journal and the settings are not. Nothing a user typed may ever live only in the index.
- Cost: the database cannot answer "which installations point at this path". Anything of that shape — the removal preview's other readers — is computed from the in-memory result, where attribution already produces it.
- Cost: an unparseable row loses the whole index, not one installation. The reader treats it as no scan at all, rescanning on the next launch, which is the same recovery the acceptance criterion already demands.
