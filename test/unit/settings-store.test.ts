import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { openIndexDatabase } from '../../src/main/db/database'
import { createLogSink } from '../../src/main/diagnostics/log'
import { createSettingsStore, type SettingsStore } from '../../src/main/settings/store'
import type { AgentId } from '../../src/shared/agents'

const migrationsFolder = join(process.cwd(), 'drizzle')
const temporary: string[] = []

const storeOver = (db: Database, defaultSelection: () => readonly AgentId[]): SettingsStore =>
  createSettingsStore({
    db,
    log: createLogSink({ file: join(tmpdir(), 'harnspace-settings-test.log'), sessionId: 'ses_test' }),
    defaultSelection,
  })

const openDatabase = (): { db: Database; file: string } => {
  const directory = mkdtempSync(join(tmpdir(), 'harnspace-settings-'))
  temporary.push(directory)
  const file = join(directory, 'index.sqlite')
  const opened = openIndexDatabase({ file, migrationsFolder })
  if (opened.kind !== 'ready') throw new Error(`database did not open: ${opened.kind}`)
  return { db: opened.db, file }
}

const storedKeys = (db: Database): string[] =>
  (db.prepare('SELECT key FROM app_meta ORDER BY key').all() as { key: string }[]).map((row) => row.key)

afterEach(() => {
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('the settings store before Setup completes', () => {
  it('follows the live available-agent default and stores nothing until the person acts', () => {
    const { db } = openDatabase()
    let available: AgentId[] = ['claude-code']
    const store = storeOver(db, () => available)

    expect(store.read().settings.agentSelection).toEqual(['claude-code'])
    expect(storedKeys(db)).toEqual([])

    available = ['codex']
    expect(store.read().settings.agentSelection).toEqual(['codex'])
    expect(storedKeys(db)).toEqual([])

    store.patch({ agentSelection: ['claude-code'] })
    available = ['opencode']
    expect(store.read().settings.agentSelection).toEqual(['claude-code'])
    expect(storedKeys(db)).toEqual(['agent_selection'])
  })

  it('persists the live default once on completion and then keeps it', () => {
    const { db, file } = openDatabase()
    let available: AgentId[] = []
    const first = storeOver(db, () => available)

    expect(first.read().settings.agentSelection).toEqual([])
    first.completeSetup()

    expect(first.read()).toMatchObject({
      setupCompleted: true,
      settings: { agentSelection: [] },
    })
    expect(storedKeys(db)).toEqual(['agent_selection', 'setup_completed'])

    available = ['claude-code']
    const relaunched = openIndexDatabase({ file, migrationsFolder })
    if (relaunched.kind !== 'ready') throw new Error(`database did not reopen: ${relaunched.kind}`)
    expect(storeOver(relaunched.db, () => available).read().settings.agentSelection).toEqual([])
  })
})
