import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { openIndexDatabase } from '../../src/main/db/database'
import { createLogSink, type LogSink } from '../../src/main/diagnostics/log'
import { createInvoker, type ChannelHandlers } from '../../src/main/ipc/registry'
import type { SenderFacts } from '../../src/main/ipc/guard'
import { createSettingsStore } from '../../src/main/settings/store'
import { createAppStateSource } from '../../src/main/state/app-state'
import { IPC_CHANNELS } from '../../src/shared/ipc/names'

const migrationsFolder = join(process.cwd(), 'drizzle')
const temporary: string[] = []

const trusted: SenderFacts = { isTrusted: true, origin: 'app://agent-hub', senderId: 1 }
const untrusted: SenderFacts = { isTrusted: false, origin: 'https://example.com', senderId: 2 }

interface Harness {
  readonly db: Database
  readonly log: LogSink
  readonly invoke: ReturnType<typeof createInvoker>['invoke']
}

const openHarness = async (file: string): Promise<Harness> => {
  const opened = openIndexDatabase({ file, migrationsFolder })
  if (opened.kind !== 'ready') throw new Error(`database did not open: ${opened.kind}`)

  const log = createLogSink({ file: join(file, '..', 'logs', 'main.log'), sessionId: 'ses_test' })
  const settings = createSettingsStore({ db: opened.db, log })
  const state = createAppStateSource({ settings, appVersion: '1.2.3' })
  const handlers: ChannelHandlers = {
    [IPC_CHANNELS.appState]: () => state.current(),
    [IPC_CHANNELS.settingsSet]: (patch) => {
      state.applySettingsPatch(patch)
      return null
    },
  }

  return { db: opened.db, log, invoke: createInvoker({ handlers, log }).invoke }
}

const fixtureFile = (): string => {
  const directory = mkdtempSync(join(tmpdir(), 'agent-hub-bridge-'))
  temporary.push(directory)
  return join(directory, 'index.sqlite')
}

afterEach(() => {
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('the settings bridge', () => {
  it('a setting written through the channel survives a relaunch', async () => {
    const file = fixtureFile()
    const first = await openHarness(file)

    const written = await first.invoke(IPC_CHANNELS.settingsSet, { theme: 'dark', agentSelection: ['codex'] }, trusted)
    expect(written).toEqual({ ok: true, data: null })
    first.db.close()

    // Relaunch: a new connection, a new store, the same file.
    const second = await openHarness(file)
    const state = await second.invoke(IPC_CHANNELS.appState, undefined, trusted)

    expect(state.ok).toBe(true)
    if (!state.ok) return
    expect(state.data).toMatchObject({
      revision: 0,
      appVersion: '1.2.3',
      setupCompleted: false,
      settings: { theme: 'dark', agentSelection: ['codex'] },
      scan: null,
    })
    second.db.close()
  })

  it('rejects a malformed patch without writing, and records why', async () => {
    const file = fixtureFile()
    const harness = await openHarness(file)

    const unknownKey = await harness.invoke(IPC_CHANNELS.settingsSet, { theme: 'dark', reticle: true }, trusted)
    const badValue = await harness.invoke(IPC_CHANNELS.settingsSet, { theme: 'sepia' }, trusted)

    expect(unknownKey).toEqual({ ok: false, error: { code: 'invalid-request' } })
    expect(badValue).toEqual({ ok: false, error: { code: 'invalid-request' } })

    const stored = harness.db.prepare('SELECT COUNT(*) AS count FROM app_meta').get() as { count: number }
    expect(stored.count).toBe(0)
    harness.db.close()
  })

  it('refuses an untrusted sender before it touches the database', async () => {
    const file = fixtureFile()
    const harness = await openHarness(file)

    const refused = await harness.invoke(IPC_CHANNELS.settingsSet, { theme: 'light' }, untrusted)
    expect(refused).toEqual({ ok: false, error: { code: 'untrusted-sender' } })

    const stored = harness.db.prepare('SELECT COUNT(*) AS count FROM app_meta').get() as { count: number }
    expect(stored.count).toBe(0)
    harness.db.close()
  })

  it('answers the boot state call before a setting exists', async () => {
    const file = fixtureFile()
    const harness = await openHarness(file)

    const state = await harness.invoke(IPC_CHANNELS.appState, undefined, trusted)
    expect(state).toEqual({
      ok: true,
      data: {
        revision: 0,
        appVersion: '1.2.3',
        setupCompleted: false,
        settings: {
          theme: 'system',
          agentSelection: ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode'],
        },
        scan: null,
      },
    })
    harness.db.close()
  })
})
