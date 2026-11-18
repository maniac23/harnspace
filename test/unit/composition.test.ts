import { describe, expect, it, vi } from 'vitest'

import { IPC_CHANNELS } from '../../src/shared/ipc/names'
import type { AppState } from '../../src/shared/ipc/state'
import { TRUSTED_SENDER, createCompositionFixture } from '../support/composition'

describe('the app composition', () => {
  it('pushes the patched state once, with a revision above the boot state', async () => {
    const push = vi.fn<(state: AppState) => void>()
    const fixture = createCompositionFixture('agent-hub-composition-')

    try {
      const { invoke } = fixture.open(push)

      const boot = await invoke(IPC_CHANNELS.appState, undefined, TRUSTED_SENDER)
      if (!boot.ok) throw new Error(`boot state refused: ${boot.error.code}`)

      const written = await invoke(IPC_CHANNELS.settingsSet, { theme: 'dark' }, TRUSTED_SENDER)
      expect(written).toEqual({ ok: true, data: null })

      expect(push).toHaveBeenCalledTimes(1)
      const pushed = push.mock.calls[0]?.[0]
      if (pushed === undefined) throw new Error('nothing was pushed')

      expect(pushed).toEqual({
        ...boot.data,
        revision: boot.data.revision + 1,
        settings: { ...boot.data.settings, theme: 'dark' },
      })
    } finally {
      fixture.dispose()
    }
  })
})
