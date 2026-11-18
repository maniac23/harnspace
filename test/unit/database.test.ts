import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import BetterSqlite3 from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { openIndexDatabase, pruneCommittedJournal, quarantineIndex } from '../../src/main/db/database'
import { SCHEMA_VERSION } from '../../src/main/db/schema-version'

const migrationsFolder = join(process.cwd(), 'drizzle')
const temporary: string[] = []

const fixtureDirectory = (): string => {
  const directory = mkdtempSync(join(tmpdir(), 'agent-hub-db-'))
  temporary.push(directory)
  return directory
}

const fixtureFile = (): string => join(fixtureDirectory(), 'index.sqlite')

const tableNames = (file: string): string[] => {
  const db = new BetterSqlite3(file, { readonly: true })
  try {
    return (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]
    ).map((row) => row.name)
  } finally {
    db.close()
  }
}

afterEach(() => {
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('openIndexDatabase', () => {
  it('creates the file and runs the shipped migration in one transaction on first launch', () => {
    const file = fixtureFile()
    const opened = openIndexDatabase({ file, migrationsFolder })

    expect(opened.kind).toBe('ready')
    if (opened.kind !== 'ready') return

    expect(statSync(file).isFile()).toBe(true)
    expect(tableNames(file)).toEqual(
      expect.arrayContaining(['app_meta', 'journal', 'last_scan', 'managed_installation']),
    )
    expect(opened.applied).toBeGreaterThan(0)
    expect(Number(opened.db.pragma('user_version', { simple: true }))).toBe(SCHEMA_VERSION)
    expect(String(opened.db.pragma('journal_mode', { simple: true }))).toBe('wal')
    opened.db.close()
  })

  it('rebuilds an empty database after the file is deleted, losing only rebuild time', () => {
    const file = fixtureFile()
    const first = openIndexDatabase({ file, migrationsFolder })
    expect(first.kind).toBe('ready')
    if (first.kind !== 'ready') return

    first.db.prepare("INSERT INTO app_meta (key, value) VALUES ('theme', '\"dark\"')").run()
    first.db.close()

    for (const path of [file, `${file}-wal`, `${file}-shm`]) rmSync(path, { force: true })
    const second = openIndexDatabase({ file, migrationsFolder })
    expect(second.kind).toBe('ready')
    if (second.kind !== 'ready') return

    expect(second.applied).toBeGreaterThan(0)
    expect(second.db.prepare('SELECT COUNT(*) AS count FROM app_meta').get()).toEqual({ count: 0 })
    second.db.close()
  })

  it('refuses a database newer than the app and quarantines it only when asked', () => {
    const file = fixtureFile()
    const first = openIndexDatabase({ file, migrationsFolder })
    expect(first.kind).toBe('ready')
    if (first.kind !== 'ready') return
    first.db.close()

    const newer = new BetterSqlite3(file)
    newer.pragma(`user_version = ${SCHEMA_VERSION + 1}`)
    newer.close()

    const blocked = openIndexDatabase({ file, migrationsFolder })
    expect(blocked).toMatchObject({ kind: 'version-skew', fileVersion: SCHEMA_VERSION + 1 })

    const stillNewer = new BetterSqlite3(file, { readonly: true })
    expect(Number(stillNewer.pragma('user_version', { simple: true }))).toBe(SCHEMA_VERSION + 1)
    stillNewer.close()

    const quarantined = quarantineIndex({ file, reason: `v${SCHEMA_VERSION + 1}`, now: () => new Date(0) })
    expect(quarantined.endsWith(`index-v${SCHEMA_VERSION + 1}.sqlite`)).toBe(true)
    expect(statSync(quarantined).isFile()).toBe(true)

    const fresh = openIndexDatabase({ file, migrationsFolder })
    expect(fresh.kind).toBe('ready')
    if (fresh.kind !== 'ready') return
    expect(Number(fresh.db.pragma('user_version', { simple: true }))).toBe(SCHEMA_VERSION)
    fresh.db.close()
  })

  it('quarantines a newer database when the reset is chosen, then starts fresh', () => {
    const file = fixtureFile()
    const first = openIndexDatabase({ file, migrationsFolder })
    expect(first.kind).toBe('ready')
    if (first.kind !== 'ready') return
    first.db.close()

    const newer = new BetterSqlite3(file)
    newer.pragma(`user_version = ${SCHEMA_VERSION + 1}`)
    newer.close()

    const recovered = openIndexDatabase({
      file,
      migrationsFolder,
      now: () => new Date(0),
      onVersionSkew: () => true,
    })
    expect(recovered.kind).toBe('ready')
    if (recovered.kind !== 'ready') return
    expect(recovered.quarantined?.endsWith(`index-v${SCHEMA_VERSION + 1}.sqlite`)).toBe(true)
    expect(Number(recovered.db.pragma('user_version', { simple: true }))).toBe(SCHEMA_VERSION)
    recovered.db.close()
  })

  it('quarantines a corrupt file, reports the path and starts fresh', () => {
    const file = fixtureFile()
    writeFileSync(file, 'this is not a database')

    const opened = openIndexDatabase({ file, migrationsFolder, now: () => new Date(0) })
    expect(opened.kind).toBe('ready')
    if (opened.kind !== 'ready') return

    expect(opened.quarantined).toContain('index-corrupt-')
    expect(readFileSync(opened.quarantined!, 'utf8')).toBe('this is not a database')
    expect(tableNames(file)).toEqual(
      expect.arrayContaining(['app_meta', 'journal', 'last_scan', 'managed_installation']),
    )
    opened.db.close()
  })

  it('keeps SCHEMA_VERSION equal to the migration journal entries', () => {
    const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8')) as {
      entries: unknown[]
    }
    expect(SCHEMA_VERSION).toBe(journal.entries.length)
  })

  it('prunes only committed journal rows older than thirty days', () => {
    const file = fixtureFile()
    const opened = openIndexDatabase({ file, migrationsFolder })
    expect(opened.kind).toBe('ready')
    if (opened.kind !== 'ready') return

    const insert = opened.db.prepare(`
      INSERT INTO journal (id, operation, agent_id, source_id, resource_name, target_path, state, created_at, updated_at)
      VALUES (?, 'install', 'codex', 'native', 'deploy', '.agents/skills/deploy', ?, ?, ?)
    `)
    insert.run('jrn_old_committed', 'committed', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
    insert.run('jrn_new_committed', 'committed', '2026-06-01T00:00:00.000Z', '2026-06-01T00:00:00.000Z')
    insert.run('jrn_old_failed', 'failed', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')

    expect(pruneCommittedJournal(opened.db, new Date('2026-07-01T00:00:00.000Z'))).toBe(1)
    expect(opened.db.prepare('SELECT id FROM journal ORDER BY id').all()).toEqual([
      { id: 'jrn_new_committed' },
      { id: 'jrn_old_failed' },
    ])
    opened.db.close()
  })
})
