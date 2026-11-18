import { describe, expect, it } from 'vitest'

import type { SenderFacts } from '../../src/main/ipc/guard'
import { IPC_CHANNELS } from '../../src/shared/ipc/names'
import { APP_VERSION, TRUSTED_SENDER, createCompositionFixture } from '../support/composition'

const untrusted: SenderFacts = { isTrusted: false, origin: 'https://example.com', senderId: 2 }

describe('the settings bridge', () => {
  it('a setting written through the channel survives a relaunch', async () => {
    const fixture = createCompositionFixture('agent-hub-bridge-')

    try {
      const first = fixture.open()
      const written = await first.invoke(
        IPC_CHANNELS.settingsSet,
        { theme: 'dark', agentSelection: ['codex'] },
        TRUSTED_SENDER,
      )
      expect(written).toEqual({ ok: true, data: null })
      first.db.close()

      // Relaunch: a new connection, a new composition, the same file.
      const second = fixture.open()
      const state = await second.invoke(IPC_CHANNELS.appState, undefined, TRUSTED_SENDER)

      expect(state.ok).toBe(true)
      if (!state.ok) return
      expect(state.data).toMatchObject({
        revision: 0,
        appVersion: APP_VERSION,
        setupCompleted: false,
        settings: { theme: 'dark', agentSelection: ['codex'] },
        scan: null,
      })
    } finally {
      fixture.dispose()
    }
  })

  it('rejects a malformed patch without writing a row', async () => {
    const fixture = createCompositionFixture('agent-hub-bridge-')

    try {
      const { db, invoke } = fixture.open()

      const unknownKey = await invoke(IPC_CHANNELS.settingsSet, { theme: 'dark', reticle: true }, TRUSTED_SENDER)
      const badValue = await invoke(IPC_CHANNELS.settingsSet, { theme: 'sepia' }, TRUSTED_SENDER)

      expect(unknownKey).toEqual({ ok: false, error: { code: 'invalid-request' } })
      expect(badValue).toEqual({ ok: false, error: { code: 'invalid-request' } })

      const stored = db.prepare('SELECT COUNT(*) AS count FROM app_meta').get() as { count: number }
      expect(stored.count).toBe(0)
    } finally {
      fixture.dispose()
    }
  })

  it('refuses an untrusted sender before it touches the database', async () => {
    const fixture = createCompositionFixture('agent-hub-bridge-')

    try {
      const { db, invoke } = fixture.open()

      const refused = await invoke(IPC_CHANNELS.settingsSet, { theme: 'light' }, untrusted)
      expect(refused).toEqual({ ok: false, error: { code: 'untrusted-sender' } })

      const stored = db.prepare('SELECT COUNT(*) AS count FROM app_meta').get() as { count: number }
      expect(stored.count).toBe(0)
    } finally {
      fixture.dispose()
    }
  })

  it('answers the boot state call before a setting exists', async () => {
    const fixture = createCompositionFixture('agent-hub-bridge-')

    try {
      const { invoke } = fixture.open()

      const state = await invoke(IPC_CHANNELS.appState, undefined, TRUSTED_SENDER)
      expect(state).toEqual({
        ok: true,
        data: {
          revision: 0,
          appVersion: APP_VERSION,
          setupCompleted: false,
          settings: {
            theme: 'system',
            agentSelection: ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode'],
          },
          scan: null,
        },
      })
    } finally {
      fixture.dispose()
    }
  })
})
