import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { openIndexDatabase } from '../../src/main/db/database'
import { createLogSink } from '../../src/main/diagnostics/log'
import { createSettingsStore, type SettingsStore, type StoredSettings } from '../../src/main/settings/store'
import { StateCompositionError, createAppStateSource } from '../../src/main/state/app-state'
import { AppStateSchema, type AgentAvailability, type LastScanOutcome, type Theme } from '../../src/shared/ipc/state'
import { scanOf } from '../support/scan-fixtures'

const migrationsFolder = join(process.cwd(), 'drizzle')
const temporary: string[] = []

/** A source over a given store, for the shapes a real store cannot be made to return. */
const sourceOver = (settings: SettingsStore): ReturnType<typeof createAppStateSource> =>
  createAppStateSource({
    settings,
    appVersion: '1.2.3',
    adapters: [],
    readAvailability: () => [],
    readScan: () => null,
    readScanOutcome: () => null,
    readBackups: () => [],
    readBackupsPruned: () => 0,
    readRecoveries: () => [],
  })

/** A store whose reads are the test's; the composer never writes, so the writes are unreachable. */
const fakeStore = (read: SettingsStore['read']): SettingsStore => ({
  read,
  patch: () => {
    throw new Error('the composition does not write settings')
  },
  completeSetup: () => {
    throw new Error('the composition does not complete Setup')
  },
})

const thrownBy = (action: () => unknown): unknown => {
  try {
    action()
    return null
  } catch (error) {
    return error
  }
}

const openSource = (): { db: Database; source: ReturnType<typeof createAppStateSource> } => {
  const directory = mkdtempSync(join(tmpdir(), 'harnspace-state-'))
  temporary.push(directory)
  const file = join(directory, 'index.sqlite')

  const opened = openIndexDatabase({ file, migrationsFolder })
  if (opened.kind !== 'ready') throw new Error(`database did not open: ${opened.kind}`)

  const log = createLogSink({ file: join(directory, 'logs', 'main.log'), sessionId: 'ses_test' })
  const settings = createSettingsStore({ db: opened.db, log })

  return {
    db: opened.db,
    source: createAppStateSource({
      settings,
      appVersion: '1.2.3',
      adapters: [],
      readAvailability: () => [],
      readScan: () => null,
      readScanOutcome: () => null,
      readBackups: () => [],
      readBackupsPruned: () => 0,
      readRecoveries: () => [],
    }),
  }
}

afterEach(() => {
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('the app state main composes', () => {
  it('is revision 0 with no scan until the first import', () => {
    const { db, source } = openSource()

    expect(AppStateSchema.parse(source.current())).toEqual({
      revision: 0,
      appVersion: '1.2.3',
      setupCompleted: false,
      settings: {
        theme: 'system',
        agentSelection: ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode'],
      },
      availability: [],
      adapters: [],
      scan: null,
      lastScanOutcome: null,
      backups: [],
      backupsPruned: 0,
      recoveries: [],
    })
    db.close()
  })

  it('carries live availability before the first scan, re-probed on every composition', () => {
    let availability: readonly AgentAvailability[] = [
      { agentId: 'claude-code', isAvailable: true },
      { agentId: 'codex', isAvailable: false },
    ]
    const source = createAppStateSource({
      settings: fakeStore(() => ({
        setupCompleted: false,
        settings: { theme: 'system', agentSelection: ['claude-code'] },
      })),
      appVersion: '1.2.3',
      adapters: [],
      readAvailability: () => availability,
      readScan: () => null,
      readScanOutcome: () => null,
      readBackups: () => [],
      readBackupsPruned: () => 0,
      readRecoveries: () => [],
    })

    const before = source.current()
    expect(before.scan).toBeNull()
    expect(before.availability).toEqual(availability)

    availability = [{ agentId: 'codex', isAvailable: true }]
    expect(source.markChanged().availability).toEqual(availability)
  })

  it('keeps the last good scan on a failed pass and clears the failure on the next import', () => {
    let scan = scanOf({ generation: 1 })
    let outcome: LastScanOutcome | null = { kind: 'ok', generation: 1 }
    const source = createAppStateSource({
      settings: fakeStore(() => ({
        setupCompleted: true,
        settings: { theme: 'system', agentSelection: ['claude-code'] },
      })),
      appVersion: '1.2.3',
      adapters: [],
      readAvailability: () => [],
      readScan: () => scan,
      readScanOutcome: () => outcome,
      readBackups: () => [],
      readBackupsPruned: () => 0,
      readRecoveries: () => [],
    })

    const before = source.current()
    outcome = { kind: 'failed', generation: 2, code: 'scan-failed' }
    const failed = source.markChanged()

    expect(failed.scan).toEqual(before.scan)
    expect(failed.lastScanOutcome).toEqual({ kind: 'failed', generation: 2, code: 'scan-failed' })
    expect(failed.revision).toBe(before.revision + 1)

    scan = scanOf({ generation: 2 })
    outcome = { kind: 'ok', generation: 2 }
    const succeeded = source.markChanged()

    expect(succeeded.scan?.generation).toBe(2)
    expect(succeeded.lastScanOutcome).toEqual({ kind: 'ok', generation: 2 })
  })

  it('bumps the revision for each settings change and returns the whole state', () => {
    const { db, source } = openSource()

    const themed = AppStateSchema.parse(source.applySettingsPatch({ theme: 'dark' }))
    const selected = AppStateSchema.parse(source.applySettingsPatch({ agentSelection: ['codex'] }))

    expect(themed.revision).toBe(1)
    expect(selected.revision).toBe(2)
    expect(selected.settings).toEqual({ theme: 'dark', agentSelection: ['codex'] })
    expect(source.current()).toEqual(selected)
    db.close()
  })

  it('bumps the revision on every settings call, so a push follows every patch', () => {
    const { db, source } = openSource()

    expect(source.applySettingsPatch({}).revision).toBe(1)
    expect(source.current().revision).toBe(1)
    db.close()
  })

  it('composes exactly the schema’s fields, so an extra property on the store’s value cannot ride along', () => {
    const store = fakeStore(
      () =>
        ({
          setupCompleted: false,
          settings: { theme: 'system', agentSelection: ['codex'] },
          reticle: true,
        }) as StoredSettings,
    )

    const state = sourceOver(store).current()

    expect(Object.keys(state).sort()).toEqual([
      'adapters',
      'appVersion',
      'availability',
      'backups',
      'backupsPruned',
      'lastScanOutcome',
      'recoveries',
      'revision',
      'scan',
      'settings',
      'setupCompleted',
    ])
    expect(state).not.toHaveProperty('reticle')
    expect(AppStateSchema.safeParse(state).success).toBe(true)
  })

  it('refuses a value outside a field’s union, carrying the offending path', () => {
    const store = fakeStore(() => ({
      setupCompleted: false,
      settings: { theme: 'sepia' as unknown as Theme, agentSelection: ['codex'] },
    }))

    const thrown = thrownBy(() => sourceOver(store).current())

    expect(thrown).toBeInstanceOf(StateCompositionError)
    expect((thrown as StateCompositionError).issues).toContain('settings.theme')
  })

  it('refuses a value that turns bad after a patch, not only at the boot read', () => {
    let theme: Theme = 'system'
    const store: SettingsStore = {
      read: () => ({ setupCompleted: false, settings: { theme, agentSelection: ['codex'] } }),
      patch: () => {
        theme = 'sepia' as unknown as Theme
        return { setupCompleted: false, settings: { theme, agentSelection: ['codex'] } }
      },
      completeSetup: () => ({ setupCompleted: true, settings: { theme, agentSelection: ['codex'] } }),
    }

    const thrown = thrownBy(() => sourceOver(store).applySettingsPatch({ theme: 'dark' }))

    expect(thrown).toBeInstanceOf(StateCompositionError)
    expect((thrown as StateCompositionError).issues).toContain('settings.theme')
  })
})
