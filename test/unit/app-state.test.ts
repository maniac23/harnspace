import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { openIndexDatabase } from '../../src/main/db/database'
import { createLogSink } from '../../src/main/diagnostics/log'
import { createSettingsStore } from '../../src/main/settings/store'
import { createAppStateSource } from '../../src/main/state/app-state'

const migrationsFolder = join(process.cwd(), 'drizzle')
const temporary: string[] = []

const openSource = (): { db: Database; source: ReturnType<typeof createAppStateSource> } => {
  const directory = mkdtempSync(join(tmpdir(), 'agent-hub-state-'))
  temporary.push(directory)
  const file = join(directory, 'index.sqlite')

  const opened = openIndexDatabase({ file, migrationsFolder })
  if (opened.kind !== 'ready') throw new Error(`database did not open: ${opened.kind}`)

  const log = createLogSink({ file: join(directory, 'logs', 'main.log'), sessionId: 'ses_test' })
  const settings = createSettingsStore({ db: opened.db, log })

  return { db: opened.db, source: createAppStateSource({ settings, appVersion: '1.2.3' }) }
}

afterEach(() => {
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('the app state main composes', () => {
  it('is revision 0 with no scan until the first import', () => {
    const { db, source } = openSource()

    expect(source.current()).toEqual({
      revision: 0,
      appVersion: '1.2.3',
      setupCompleted: false,
      settings: {
        theme: 'system',
        agentSelection: ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode'],
      },
      scan: null,
    })
    db.close()
  })

  it('bumps the revision for each settings change and returns the whole state', () => {
    const { db, source } = openSource()

    const themed = source.applySettingsPatch({ theme: 'dark' })
    const selected = source.applySettingsPatch({ agentSelection: ['codex'] })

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
})
