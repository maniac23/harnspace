import { describe, expect, it, vi } from 'vitest'

import { clearIndex } from '../../src/main/db/importer'
import type { AppState } from '../../src/shared/ipc/state'
import { createFixtureHome } from '../support/fixture-home'
import { createCompositionFixture, TRUSTED_SENDER } from '../support/composition'

/**
 * Setup's durable half, through the composition the launch builds: completion
 * is remembered, finishing or skipping it never starts a second scan when one
 * has already landed, and a missing index is filled in by the completion call.
 */

const settle = async (push: { mock: { calls: unknown[][] } }, predicate: (state: AppState) => boolean) => {
  await vi.waitFor(() => {
    const state = push.mock.calls.at(-1)?.[0] as AppState | undefined
    expect(state).toBeDefined()
    expect(predicate(state as AppState)).toBe(true)
  })
  return push.mock.calls.at(-1)?.[0] as AppState
}

describe('setup completion', () => {
  it('records the flag, pushes it, and remembers it across a relaunch', async () => {
    const home = createFixtureHome()
    const fixture = createCompositionFixture('agent-hub-setup-', { home })
    const push = vi.fn<(state: AppState) => void>()

    try {
      const first = fixture.open(push)
      const boot = await first.invoke('app:state', undefined, TRUSTED_SENDER)
      if (!boot.ok) throw new Error(`boot state refused: ${boot.error.code}`)
      expect(boot.data.setupCompleted).toBe(false)

      await expect(first.invoke('app:completeSetup', undefined, TRUSTED_SENDER)).resolves.toEqual({
        ok: true,
        data: null,
      })

      const completed = await settle(push, (state) => state.setupCompleted)
      expect(completed.setupCompleted).toBe(true)
      first.db.close()

      const second = fixture.open()
      const relaunched = await second.invoke('app:state', undefined, TRUSTED_SENDER)
      if (!relaunched.ok) throw new Error(`relaunch state refused: ${relaunched.error.code}`)
      expect(relaunched.data.setupCompleted).toBe(true)
    } finally {
      fixture.dispose()
      home.dispose()
    }
  })

  it('does not repeat the launch scan when one has already finished', async () => {
    const home = createFixtureHome()
    const fixture = createCompositionFixture('agent-hub-setup-', { home })
    const push = vi.fn<(state: AppState) => void>()

    try {
      const { invoke } = fixture.open(push)
      const boot = await invoke('app:state', undefined, TRUSTED_SENDER)
      if (!boot.ok) throw new Error(`boot state refused: ${boot.error.code}`)
      const generation = boot.data.scan?.generation
      expect(generation).toBe(1)

      await invoke('app:completeSetup', undefined, TRUSTED_SENDER)
      const completed = await settle(push, (state) => state.setupCompleted)

      expect(completed.scan?.generation).toBe(generation)
    } finally {
      fixture.dispose()
      home.dispose()
    }
  })

  it('completes with a scan scoped to a selection changed before Setup finished', async () => {
    const home = createFixtureHome()
    const fixture = createCompositionFixture('agent-hub-setup-', { home })
    const push = vi.fn<(state: AppState) => void>()

    try {
      const { invoke } = fixture.open(push)

      // Before Setup completes this starts nothing; Setup's completion owns the pass.
      await invoke('settings:set', { agentSelection: ['codex'] }, TRUSTED_SENDER)
      await invoke('app:completeSetup', undefined, TRUSTED_SENDER)

      const completed = await settle(
        push,
        (state) => state.setupCompleted && state.scan?.agents.map((agent) => agent.agentId).join(',') === 'codex',
      )

      expect(completed.settings.agentSelection).toEqual(['codex'])
      expect(completed.scan?.generation).toBe(2)
      expect(completed.scan?.installations).toEqual([])
    } finally {
      fixture.dispose()
      home.dispose()
    }
  })

  it('starts a scan when no index has finished, so skipping every step still converges', async () => {
    const home = createFixtureHome()
    const fixture = createCompositionFixture('agent-hub-setup-', { home })
    const push = vi.fn<(state: AppState) => void>()

    try {
      const { db, invoke } = fixture.open(push)
      clearIndex(db)

      await invoke('app:completeSetup', undefined, TRUSTED_SENDER)
      const completed = await settle(push, (state) => state.setupCompleted && state.scan !== null)

      expect(completed.scan?.generation).toBe(1)
      expect(completed.scan?.installations).toEqual([])
    } finally {
      fixture.dispose()
      home.dispose()
    }
  })
})
