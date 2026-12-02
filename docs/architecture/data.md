# The database

What survives a relaunch: four tables, which of them are disposable, the one function allowed to write the index, how migrations run inside a packaged app, and what happens when the file is newer than the app, corrupt, or already open. [ADR-0003](../adr/0003-index-is-one-value.md) records why the index is one value rather than five entity tables.

The `ScanResult` and the managed baseline are [`discovery.md`](discovery.md)'s; journal states, their recovery and backup retention are [`write-path.md`](write-path.md)'s; the manifest that makes a directory a backup is [`backup-format.md`](backup-format.md)'s; `AppState`, `revision` and what a write pushes are [`ipc.md`](ipc.md)'s. Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md).

## Scope

Owned here: the file, its location and its isolation; the four tables and their columns; durable versus derived; the importer and its generation guard; what a reset clears; settings as stored values; migrations and their launch sequence; version skew and the failure modes that follow from a disposable index; journal retention; the tests this model implies.

Owned elsewhere, and not restated:

| Concern                                                             | Owner                                                        |
| ------------------------------------------------------------------- | ------------------------------------------------------------ |
| The scan, attribution, identity, statuses, the baseline as an input | [`discovery.md`](discovery.md)                               |
| Write plan, journal states, recovery, backup retention              | [`write-path.md`](write-path.md)                             |
| Backup manifest and verification levels                             | [`backup-format.md`](backup-format.md)                       |
| `AppState`, `revision`, state pushes, settings channels             | [`ipc.md`](ipc.md)                                           |
| Migrations arriving in the packaged app at all                      | [`stack-verification.md`](../research/stack-verification.md) |
| Log sink, format, redaction, retention                              | [`diagnostics.md`](diagnostics.md)                           |

## The file

```
~/Library/Application Support/Harnspace/index.sqlite
```

One file, plus the `-wal` and `-shm` siblings SQLite creates in WAL mode. Every connection sets `journal_mode = WAL`, `foreign_keys = ON` and a `busy_timeout`; `foreign_keys` is on even though this schema declares no relation, so a future one cannot be born unenforced.

- **The development build uses its own `userData` directory.** Otherwise a developer's migration silently upgrades the index of the app they are testing against real agent directories, which is the one way this design can lose a user's managed records without asking.
- **One process owns the file.** `app.requestSingleInstanceLock()` is a data-layer requirement, not a UX nicety: two copies would both reconcile the journal at launch and both believe they hold the write mutex. The second instance exits and focuses the first.
- **Nothing else in the app opens it.** The renderer holds the index in memory ([`ipc.md`](ipc.md)); tests open a fixture file.

## Durable and derived

The rule the whole design hangs on: **the index is disposable, the database is not.** Anything restated as "the database is disposable" is now false and would license losing the one thing Harnspace cannot rebuild.

| Table                  | Kind    | Rebuilt by                          | What deleting the file costs                                                    |
| ---------------------- | ------- | ----------------------------------- | ------------------------------------------------------------------------------- |
| `managed_installation` | durable | reinstalling, or restoring a backup | every Managed Installation becomes Detected; drift is invisible until reinstall |
| `journal`              | durable | nothing                             | an interrupted write loses its classification; the backup it names still exists |
| `app_meta`             | durable | the user                            | theme, agent selection and the Setup flag                                       |
| `last_scan`            | derived | the next scan                       | rebuild time, and nothing else                                                  |

The consequence is a rule about scope rather than storage: **nothing a user typed may live only here.** Favorites, tags and notes are therefore in no table — they are absent from [`scope.md`](../product/scope.md), and when they arrive they need a store that is not the index and an export path.

Agents, sources, resources, installations, problems and backups get no tables. Agents and sources are code in the adapter registry ([`adapters.md`](adapters.md)); the scan result is `last_scan`; a backup's manifest is its own index.

## The schema

```sql
CREATE TABLE managed_installation (
  agent_id     TEXT    NOT NULL,
  kind         TEXT    NOT NULL,              -- 'skill' today; the record describes a Resource
  path         TEXT    NOT NULL,              -- home-relative, e.g. '.agents/skills/deploy'
  tree_hash    TEXT    NOT NULL,              -- 'sha256:…', the canonical hash of backup-format
  installed_at TEXT    NOT NULL,              -- ISO-8601 UTC
  origin_kind  TEXT    NOT NULL CHECK (origin_kind IN ('local-path', 'git-url')),
  origin_path  TEXT    NOT NULL,
  backup_id    TEXT,                          -- the backup taken by the install that made it
  PRIMARY KEY (agent_id, path)
);

CREATE TABLE journal (
  id                   TEXT NOT NULL PRIMARY KEY,   -- 'jrn_…', time-sortable
  operation            TEXT NOT NULL CHECK (operation IN ('install', 'remove', 'restore')),
  agent_id             TEXT NOT NULL,
  source_id            TEXT NOT NULL,
  resource_name        TEXT NOT NULL,
  target_path          TEXT NOT NULL,
  stage_path           TEXT,
  backup_id            TEXT,
  expected_source_hash TEXT,
  expected_target_hash TEXT,
  readers              TEXT,                          -- JSON: [{ agentId, sourceId, availability }], every other reader of target_path
  state                TEXT NOT NULL CHECK (state IN (
                         'planned', 'backed-up', 'staged', 'swapped',
                         'verified', 'committed', 'failed', 'unresolved')),
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  failure              TEXT                          -- JSON: { step, code, message }
);

CREATE TABLE app_meta (
  key   TEXT NOT NULL PRIMARY KEY,                  -- 'setup_completed' | 'theme' | 'agent_selection'
  value TEXT NOT NULL                               -- JSON
);

CREATE TABLE last_scan (
  id           INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  generation   INTEGER NOT NULL,
  started_at   TEXT    NOT NULL,
  completed_at TEXT    NOT NULL,
  payload      TEXT    NOT NULL                     -- the whole ScanResult, JSON
);
```

Five notes carry the shape:

- **The managed record is keyed by `(agent_id, path)` and never by source.** Matching ignores the source id ([`discovery.md`](discovery.md)), so a descriptor change cannot orphan a record. A shared directory yielding Managed for one agent and Detected for three is exactly what this key produces. Deleting that path deletes every record that names it, because the path is gone for each agent that shared it.
- **`path` is home-relative** for the same reason a manifest's `targetPath` is: the record is durable, so a home directory that moves must not orphan it. Resolution happens against the scan's home root, which tests override.
- **`kind` exists although only skills are writable.** The record describes a Resource, and a row that cannot say what it is would read as skill-only by accident — one column now, against a migration on a durable table later.
- **`backup_id` on both durable tables may name a pruned backup.** There is no relation to enforce, because there is no backup table; a stale id is a Reveal that reports `not-found`, which is already the bridge's rule.
- **`readers` is the remove's honesty, made durable.** A remove records every other (agent, source) pair whose source resolves to the deleted path — the neutral-directory fan-out, including a source that reaches it through a symlink — as JSON, so who else reads the path — or would read it once its agent is set up — is a fact in the journal rather than a line a preview remembered. Each reader also records `availability: 'available' | 'potential'`, the same descriptor-root fact the preview showed. An install or restore leaves it null; a null or unreadable value reads as no readers.
- **No secondary indexes.** Every table is read whole: the baseline once per scan, the journal once at launch, `app_meta` for a handful of keys, `last_scan` for the boot state. There is no query to index.

Timestamps are ISO-8601 UTC text, enums are text with `CHECK`, and every primary key is the natural one — no surrogate ids, because nothing addresses a row by id except `journal.id` and the backup's own id, which are already the app's identities.

## The importer

`last_scan` has exactly one writer, and it is the function that persists a `ScanResult`. Nothing else patches it — not a completed write, not a restore, not a settings change. That invariant is what makes the index trustworthy: **the stored result is always a scan result**, so every status in the UI came from the same pass that produced the installation it belongs to.

- **One transaction.** `BEGIN IMMEDIATE`, compare `generation` against the stored row, upsert row `id = 1`, commit. The whole result replaces the previous one, which is why no installation can linger after a file vanishes.
- **The generation guard rejects an older result.** A stale import writes nothing and pushes nothing; it is logged. It cannot occur while scans are serialised, which is why the guard is a cheap assertion rather than a mechanism.
- **Import is idempotent.** Two scans of an unchanged home differ only in generation, timestamps and counters ([`discovery.md`](discovery.md)), so importing either produces the same row — which is what lets fixture tests assert the stored value.
- **A committed write is followed by a scan.** The write's own verification proves the files; only a scan can produce the four Installations a neutral directory now yields, recompute shadowing and status, and reconcile the record it just wrote. The user sees the result when that import pushes state, a second or two later.
- **A payload that no longer parses or no longer matches `ScanResultSchema` is not a partial scan.** Reading it clears row `id = 1` and names the issue paths in `state-invalid`; the state reads as no scan until the next import, and the next pass rebuilds it. A hand-edited row cannot poison the first paint. The whole-file corruption path below still owns an index that will not open.

## Reset

`app:resetIndex` is `DELETE FROM last_scan` in one transaction, then a scan. It keeps `managed_installation`, `journal` and `app_meta`, so statuses survive it — the property [`discovery.md`](discovery.md) promises and the reason the UI offers reset rather than deletion.

Deleting the file is the same operation plus the durable tables: every Installation degrades to Detected on the next launch, recoverable only by reinstalling or restoring a backup. That asymmetry is the documented cost of the baseline being an input, not a derived fact.

## Backups are not indexed

The presence of `manifest.json` is the definition of a complete backup, and `AppState.backups` is a manifest minus its file entries ([`backup-format.md`](backup-format.md), [`ipc.md`](ipc.md)). A table would be a second truth that can disagree with the directory the user can open in Finder, so there is none: at boot and on every state mutation main reads the ≤ 20 manifests, sets `usable` from whether each parses and its `formatVersion` is understood, and orders them by the time-sortable directory name. A directory whose manifest cannot be read is listed as unusable with only its id, so it can still be deleted; hiding it would leave a backup the user can neither restore nor remove. Entries, sizes and hashes are verified when a restore is previewed, never when a list is drawn.

## Settings and app metadata

`app_meta` is a key/value table with JSON values, and `ipc.md`'s `Settings` maps onto exactly three keys: `setup_completed`, `theme`, `agent_selection`. Typed values come from Zod on read, so a new preference is a new key rather than a migration — which is the whole reason for the shape.

- **Missing is the default.** An absent key means `theme: 'system'`, every available agent selected, setup not completed.
- **An unparseable value is absent.** A preference is not truth; it degrades to its default and logs, unlike a corrupt index, which cannot degrade.
- **`theme` is read before the window exists**, so the first paint is already in the right appearance and no preference file has to be consulted a second time.
- **There is no configuration file.** One store, one write path, one thing to explain in Setup's disclosure.

## Migrations

`drizzle-kit generate` is the only thing that writes migration SQL. `drizzle-kit push` is never run — not on a developer's machine either, because a schema that exists in one database and not in the migration history is exactly how a packaged app opens a schema it cannot migrate.

**Shipping.** `generate` emits `drizzle/<tag>.sql` plus `drizzle/meta/_journal.json`, and the runtime migrator reads exactly those two things; snapshots are `drizzle-kit`'s own. Vite does not bundle them ([#10](https://github.com/maniac23/harnspace/issues/10)), so the folder ships through electron-builder's `extraResources` and resolves from `process.resourcesPath` in a packaged app, from the module's own directory in development.

**The launch sequence**, in main, synchronous, before the window:

1. Resolve `userData`, open the file, set pragmas.
2. Read `PRAGMA user_version`.
3. If it is **greater** than `SCHEMA_VERSION`, stop — version skew, below.
4. Otherwise call `migrate(db, { migrationsFolder })`.
5. Write `PRAGMA user_version = SCHEMA_VERSION`.
6. Only then create the window.

Three properties of the migrator matter, verified against `drizzle-orm@0.45.4`:

- **All pending migrations run in one `BEGIN`/`COMMIT`**, rolling back on the first failure. A half-migrated schema is impossible, so there is no manual repair path to write — a failed migration is a failure to open, and the error screen says so.
- **The ledger is the newest `created_at`, not a per-file record.** `__drizzle_migrations` is read with `ORDER BY created_at DESC LIMIT 1` and every migration at or below it is skipped, so files are **append-only**: a back-dated, reordered or edited migration is silently ignored rather than re-applied. A migration is a new file with a new timestamp, and fixing a broken one means adding another.
- **`migrate()` is synchronous**, like everything on better-sqlite3, which is why it can run before the window exists without a splash screen.

`SCHEMA_VERSION` is a constant equal to the number of journal entries, and a test asserts that equality — the one way the guard can rot is a migration landing without the constant moving.

Version 1 ships a generated `0000` built from an empty database, so the first release is exercised by the same path every later one uses and there is no hand-written `CREATE TABLE` to drift.

## Version skew and failure modes

**A newer database.** Drizzle cannot detect it: an older app sees the newer app's newest `created_at`, concludes every migration it knows is already applied, and queries a schema it does not understand. `PRAGMA user_version` is the guard, and it is why the pragma is written by us rather than inferred from the ledger.

- Nothing is migrated and nothing is written to the file.
- The app shows a blocking error screen — not a working app with a partial index — offering Quit or **Reset the index**.
- Reset renames the file (with its `-wal` and `-shm` siblings) to `index-v<N>.sqlite`, starts a fresh one and rescans. The copy says what it costs: every Managed Installation becomes Detected, backed-up files are unaffected, and the renamed file is the way back to a newer app.
- The quarantined path is logged, never deleted.

**A corrupt index file** — `SQLITE_CORRUPT` or a file that will not open. Same treatment and same disclosure: quarantine to `index-corrupt-<timestamp>.sqlite`, start fresh, rescan, name the path. The index is disposable; the honest part is telling the user their statuses went with it. A payload that parses but fails its schema never reaches this path: it is cleared row-by-row above.

**A migration that throws**, a read-only `userData`, a full disk at migrate time: the app does not start, and the screen names the failure. There is no degraded mode, because every screen reads from this file.

## Journal retention

The journal is never pruned while it is referenced ([`write-path.md`](write-path.md)), and nothing reads a finished entry — there is no activity feed. So: `committed` rows older than 30 days are deleted at launch; `failed` and `unresolved` rows are kept indefinitely, because each may name a backup that still exists and `unresolved` is a live condition rather than history. No setting, no count, no UI.

## Tests this model implies

Against a fixture home and a fixture database, never a real agent directory:

- deleting the file mid-life yields the same Installations as Detected on the next launch, and the backup directory is untouched;
- `resetIndex` preserves statuses, and the same fixture without a reset shows them as Managed;
- a committed write lands a scan, and no code path other than the importer writes `last_scan`;
- an import with a generation at or below the stored one is rejected and leaves the row byte-identical;
- a hand-corrupted `last_scan.payload` is cleared, logged as `state-invalid` with its issue paths, and reads as no scan rather than a crash or an empty result;
- `SCHEMA_VERSION` equals the number of `meta/_journal.json` entries;
- a migration added with an earlier timestamp is skipped, proving the append-only rule rather than trusting it;
- a `user_version` above `SCHEMA_VERSION` blocks every write, migrates nothing, and quarantines on reset;
- a corrupt file quarantines, rescans, and reports the path;
- a second instance does not acquire the lock and does not open the file;
- a `verified` journal transition and its managed record land together: a crash between them leaves neither;
- a remove's journal names every other (agent, source) pair that resolves to the deleted path, and an install's names none;
- a manifest deleted by hand disappears from the list, and a manifest with an unknown `formatVersion` is listed as unusable;
- a malformed `app_meta` value reads as its default and changes no other key.

## Deferrals

| Deferred                                           | Traced to                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Favorites, tags and notes                          | not in [`scope.md`](../product/scope.md); user-authored data needs a non-disposable store and an export |
| Settings export, import and custom paths           | [`scope.md`](../product/scope.md) defers them                                                           |
| Full-text search, and any SQL query surface        | filtering is in memory over tens of items                                                               |
| Scan history, counters over time, an activity feed | none of the seven workflows has one                                                                     |
| Compaction, `VACUUM`, database size growth         | the index is one row; reset is the escape hatch                                                         |
| A second window sharing the file                   | [`ipc.md`](ipc.md) already allows it; nothing here would change                                         |
