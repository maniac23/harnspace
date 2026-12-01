import { describe, expect, it, vi } from 'vitest'

import type { SenderFacts } from '../../src/main/ipc/guard'
import type { AppState } from '../../src/shared/ipc/state'
import { APP_VERSION, TRUSTED_SENDER, createCompositionFixture } from '../support/composition'

const untrusted: SenderFacts = { isTrusted: false, origin: 'https://example.com', senderId: 2 }

describe('the settings bridge', () => {
  it('a setting written through the channel survives a relaunch', async () => {
    const fixture = createCompositionFixture('agent-hub-bridge-')
    const pushes: AppState[] = []

    try {
      const first = fixture.open((state) => pushes.push(state))
      const written = await first.invoke('settings:set', { theme: 'dark', agentSelection: ['codex'] }, TRUSTED_SENDER)
      expect(written).toEqual({ ok: true, data: null })
      // The post-Setup selection change scopes a pass; let it land before the
      // connection closes, or its failure handler composes against a dead DB.
      await vi.waitFor(() => {
        expect(pushes.at(-1)?.scan?.agents.map((agent) => agent.agentId)).toEqual(['codex'])
      })
      first.db.close()

      // Relaunch: a new connection, a new composition, the same file.
      const second = fixture.open()
      const state = await second.invoke('app:state', undefined, TRUSTED_SENDER)

      expect(state.ok).toBe(true)
      if (!state.ok) return
      expect(state.data).toMatchObject({
        revision: 1,
        appVersion: APP_VERSION,
        setupCompleted: true,
        settings: { theme: 'dark', agentSelection: ['codex'] },
      })
      // The launch scanned again, so the relaunch reads the newer stored result.
      expect(state.data.scan?.generation).toBeGreaterThan(1)
      expect(state.data.scan?.installations).toEqual([])
    } finally {
      fixture.dispose()
    }
  })

  it('rejects a malformed patch without writing a settings row', async () => {
    const fixture = createCompositionFixture('agent-hub-bridge-')

    try {
      const { db, invoke } = fixture.open()

      const unknownKey = await invoke('settings:set', { theme: 'dark', reticle: true }, TRUSTED_SENDER)
      const badValue = await invoke('settings:set', { theme: 'sepia' }, TRUSTED_SENDER)

      expect(unknownKey).toEqual({ ok: false, error: { code: 'invalid-request' } })
      expect(badValue).toEqual({ ok: false, error: { code: 'invalid-request' } })

      const stored = db.prepare('SELECT COUNT(*) AS count FROM app_meta').get() as { count: number }
      expect(stored.count).toBe(1)
    } finally {
      fixture.dispose()
    }
  })

  it('refuses an untrusted sender before it touches the database', async () => {
    const fixture = createCompositionFixture('agent-hub-bridge-')

    try {
      const { db, invoke } = fixture.open()

      const refused = await invoke('settings:set', { theme: 'light' }, untrusted)
      expect(refused).toEqual({ ok: false, error: { code: 'untrusted-sender' } })

      const stored = db.prepare('SELECT COUNT(*) AS count FROM app_meta').get() as { count: number }
      expect(stored.count).toBe(1)
    } finally {
      fixture.dispose()
    }
  })

  it('answers the boot state call before a setting exists', async () => {
    const fixture = createCompositionFixture('agent-hub-bridge-')

    try {
      const { invoke } = fixture.open()

      const state = await invoke('app:state', undefined, TRUSTED_SENDER)
      expect(state.ok).toBe(true)
      if (!state.ok) return

      expect(state.data).toMatchObject({
        revision: 1,
        appVersion: APP_VERSION,
        setupCompleted: true,
        settings: {
          theme: 'system',
          agentSelection: ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode'],
        },
      })
      expect(state.data.adapters.map((descriptor) => descriptor.agentId)).toEqual([
        'claude-code',
        'codex',
        'opencode',
        'cursor',
        'copilot-vscode',
      ])
      expect(state.data.scan).toMatchObject({ generation: 1, installations: [], problems: [] })
    } finally {
      fixture.dispose()
    }
  })
})
