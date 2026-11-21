import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { openIndexDatabase } from '../../src/main/db/database'
import { importScan, nextGeneration, readIndex } from '../../src/main/db/importer'
import type { ScanResult } from '../../src/shared/scan'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

const fixtures: FixtureHome[] = []
const connections: Database[] = []

const open = (fixture: FixtureHome): Database => {
  const opened = openIndexDatabase({
    file: fixture.home.resolve('.index/index.sqlite'),
    migrationsFolder: `${process.cwd()}/drizzle`,
  })
  if (opened.kind !== 'ready') throw new Error(`database did not open: ${opened.kind}`)
  connections.push(opened.db)
  return opened.db
}

const fixtureHome = (): FixtureHome => {
  const fixture = createFixtureHome()
  fixtures.push(fixture)
  return fixture
}

const result = (generation: number): ScanResult => ({
  generation,
  startedAt: '2026-11-21T10:00:00.000Z',
  completedAt: '2026-11-21T10:00:01.000Z',
  agents: [],
  resources: [],
  installations: [],
  problems: [],
  counters: {
    filesRead: 0,
    sourcesRead: 0,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: 0,
    shadowed: 0,
  },
})

const storedPayload = (db: Database): string | undefined =>
  (db.prepare('SELECT payload FROM last_scan WHERE id = 1').get() as { payload: string } | undefined)?.payload

afterEach(() => {
  for (const db of connections.splice(0)) {
    try {
      if (db.open) db.close()
    } catch {
      // Already closed.
    }
  }
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('the importer', () => {
  it('is the only writer of the index and reads back what it wrote', () => {
    const fixture = fixtureHome()
    const db = open(fixture)

    expect(storedPayload(db)).toBeUndefined()
    expect(nextGeneration(db)).toBe(1)

    const outcome = importScan(db, result(1))

    expect(outcome).toEqual({ imported: true, storedGeneration: 1 })
    expect(readIndex(db)).toEqual(result(1))
  })

  it('rejects a generation at or below the stored one without touching the row', () => {
    const fixture = fixtureHome()
    const db = open(fixture)
    importScan(db, result(2))
    const payload = storedPayload(db)

    expect(importScan(db, result(2))).toEqual({ imported: false, storedGeneration: 2 })
    expect(importScan(db, result(1))).toEqual({ imported: false, storedGeneration: 2 })
    expect(storedPayload(db)).toBe(payload)
    expect(readIndex(db)).toEqual(result(2))
  })

  it('accepts a newer generation and replaces the whole result', () => {
    const fixture = fixtureHome()
    const db = open(fixture)
    importScan(db, result(2))

    expect(importScan(db, result(3))).toEqual({ imported: true, storedGeneration: 3 })
    expect(readIndex(db)).toEqual(result(3))
    expect(nextGeneration(db)).toBe(4)
  })

  it('refuses a value that is not a scan result', () => {
    const fixture = fixtureHome()
    const db = open(fixture)

    expect(() => importScan(db, { ...result(1), generation: -1 })).toThrow()
    expect(storedPayload(db)).toBeUndefined()
  })
})
