import { describe, expect, it, vi } from 'vitest'

import type { AppState, Theme } from '../../src/shared/ipc/state'
import { AppStateSchema } from '../../src/shared/ipc/state'
import { TRUSTED_SENDER, createCompositionFixture } from '../support/composition'

describe('the app composition', () => {
  it('pushes the patched state once, with a revision above the boot state', async () => {
    const push = vi.fn<(state: AppState) => void>()
    const fixture = createCompositionFixture('harnspace-composition-')

    try {
      const { invoke } = fixture.open(push)

      const boot = await invoke('app:state', undefined, TRUSTED_SENDER)
      if (!boot.ok) throw new Error(`boot state refused: ${boot.error.code}`)
      const bootState = AppStateSchema.parse(boot.data)

      const written = await invoke('settings:set', { theme: 'dark' }, TRUSTED_SENDER)
      expect(written).toEqual({ ok: true, data: null })

      expect(push).toHaveBeenCalledTimes(1)
      const pushed = push.mock.calls[0]?.[0]
      if (pushed === undefined) throw new Error('nothing was pushed')

      expect(AppStateSchema.parse(pushed)).toEqual({
        ...bootState,
        revision: bootState.revision + 1,
        settings: { ...bootState.settings, theme: 'dark' },
      })
    } finally {
      fixture.dispose()
    }
  })

  it('applies the saved theme to native appearance at launch and only when it changes', async () => {
    const applied = vi.fn<(theme: Theme) => void>()
    const fixture = createCompositionFixture('harnspace-composition-', { applyThemeSource: applied })

    try {
      const { invoke } = fixture.open()

      expect(applied).toHaveBeenCalledTimes(1)
      expect(applied).toHaveBeenLastCalledWith('system')

      await invoke('settings:set', { theme: 'dark' }, TRUSTED_SENDER)
      expect(applied).toHaveBeenLastCalledWith('dark')

      applied.mockClear()
      await invoke('settings:set', {}, TRUSTED_SENDER)
      expect(applied).not.toHaveBeenCalled()
    } finally {
      fixture.dispose()
    }
  })
})
