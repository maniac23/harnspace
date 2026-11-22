import { sql } from 'drizzle-orm'
import { check, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/**
 * The four tables of `docs/architecture/data.md`. Generated SQL in `drizzle/`
 * is the only thing the app runs; this file exists so drizzle-kit can produce
 * it. `last_scan` carries the whole `ScanResult` as JSON because the index is
 * one value (ADR-0003).
 *
 * Timestamps are ISO-8601 UTC text and every key is the natural one. A change
 * here is a new append-only migration, never an edit to a shipped one.
 */

export const managedInstallation = sqliteTable(
  'managed_installation',
  {
    agentId: text('agent_id').notNull(),
    /** 'skill' today; the record describes a Resource. */
    kind: text('kind').notNull(),
    /** Home-relative, e.g. '.agents/skills/deploy'. */
    path: text('path').notNull(),
    treeHash: text('tree_hash').notNull(),
    installedAt: text('installed_at').notNull(),
    originKind: text('origin_kind').notNull(),
    originPath: text('origin_path').notNull(),
    backupId: text('backup_id'),
  },
  (table) => [
    primaryKey({ columns: [table.agentId, table.path] }),
    check('managed_installation_origin_kind', sql`${table.originKind} in ('local-path', 'git-url')`),
  ],
)

export const journal = sqliteTable(
  'journal',
  {
    id: text('id').primaryKey(),
    operation: text('operation').notNull(),
    agentId: text('agent_id').notNull(),
    sourceId: text('source_id').notNull(),
    resourceName: text('resource_name').notNull(),
    targetPath: text('target_path').notNull(),
    stagePath: text('stage_path'),
    backupId: text('backup_id'),
    expectedSourceHash: text('expected_source_hash'),
    expectedTargetHash: text('expected_target_hash'),
    /** JSON: every other (agent, source) pair that reads the target path. */
    readers: text('readers'),
    state: text('state').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    failure: text('failure'),
  },
  (table) => [
    check('journal_operation', sql`${table.operation} in ('install', 'remove', 'restore')`),
    check(
      'journal_state',
      sql`${table.state} in ('planned', 'backed-up', 'staged', 'swapped', 'verified', 'committed', 'failed', 'unresolved')`,
    ),
  ],
)

export const appMeta = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
})

export const lastScan = sqliteTable(
  'last_scan',
  {
    id: integer('id').primaryKey(),
    generation: integer('generation').notNull(),
    startedAt: text('started_at').notNull(),
    completedAt: text('completed_at').notNull(),
    payload: text('payload').notNull(),
  },
  (table) => [check('last_scan_single_row', sql`${table.id} = 1`)],
)
