import { describe, expect, it, vi } from 'vitest'

import type { AppState } from '../../src/shared/ipc/state'
import { createFixtureHome } from '../support/fixture-home'
import { createCompositionFixture, logEvents, TRUSTED_SENDER } from '../support/composition'

/**
 * Setup's durable half, through the composition the launch builds: a fresh run
 * reads no source before disclosure, availability is known anyway, completion
 * persists the selection and starts exactly one scoped pass, and a relaunch
 * with the flag set scans at launch from the warm index.
 */

const settle = async (push: { mock: { calls: unknown[][] } }, predicate: (state: AppState) => boolean) => {
  await vi.waitFor(() => {
    const state = push.mock.calls.at(-1)?.[0] as AppState | undefined
    expect(state).toBeDefined()
    expect(predicate(state as AppState)).toBe(true)
  })
  return push.mock.calls.at(-1)?.[0] as AppState
}

const fresh = (home: ReturnType<typeof createFixtureHome>) =>
  createCompositionFixture('agent-hub-setup-', { home, setupCompleted: false })

describe('setup completion', () => {
  it('reads nothing before disclosure, but knows which agents exist', async () => {
    const home = createFixtureHome()
    home.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\ndescription: Ship it.\n---\n')
    const fixture = fresh(home)

    try {
      const { invoke } = fixture.open()
      const boot = await invoke('app:state', undefined, TRUSTED_SENDER)
      if (!boot.ok) throw new Error(`boot state refused: ${boot.error.code}`)

      expect(boot.data.setupCompleted).toBe(false)
      expect(boot.data.scan).toBeNull()
      expect(boot.data.availability).toEqual(
        expect.arrayContaining([
          { agentId: 'claude-code', isAvailable: true },
          { agentId: 'codex', isAvailable: false },
        ]),
      )
      expect(boot.data.settings.agentSelection).toEqual(['claude-code'])
      expect(logEvents(fixture.logFile).filter((event) => event.event === 'scan-start')).toEqual([])
    } finally {
      fixture.dispose()
      home.dispose()
    }
  })

  it('records the flag, pushes it, and remembers it across a relaunch', async () => {
    const home = createFixtureHome()
    const fixture = fresh(home)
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

      const completed = await settle(push, (state) => state.setupCompleted && state.scan !== null)
      expect(completed.setupCompleted).toBe(true)
      first.db.close()

      const second = fixture.open()
      const relaunched = await second.invoke('app:state', undefined, TRUSTED_SENDER)
      if (!relaunched.ok) throw new Error(`relaunch state refused: ${relaunched.error.code}`)
      expect(relaunched.data.setupCompleted).toBe(true)
      expect(relaunched.data.scan).not.toBeNull()
    } finally {
      fixture.dispose()
      home.dispose()
    }
  })

  it('keeps the launch scan for an established install and completion does not repeat it', async () => {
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

  it('completes with one scan scoped to a selection changed before Setup finished', async () => {
    const home = createFixtureHome()
    const fixture = fresh(home)
    const push = vi.fn<(state: AppState) => void>()

    try {
      const { invoke } = fixture.open(push)

      // Before Setup completes this starts nothing; Setup's completion owns the pass.
      await invoke('settings:set', { agentSelection: ['codex'] }, TRUSTED_SENDER)
      expect(logEvents(fixture.logFile).filter((event) => event.event === 'scan-start')).toEqual([])

      await invoke('app:completeSetup', undefined, TRUSTED_SENDER)

      const completed = await settle(
        push,
        (state) => state.setupCompleted && state.scan?.agents.map((agent) => agent.agentId).join(',') === 'codex',
      )

      expect(completed.settings.agentSelection).toEqual(['codex'])
      expect(completed.scan?.generation).toBe(1)
      expect(completed.scan?.installations).toEqual([])
      expect(logEvents(fixture.logFile).filter((event) => event.event === 'scan-start')).toHaveLength(1)
    } finally {
      fixture.dispose()
      home.dispose()
    }
  })

  it('completes on a machine with no agent folders and starts one empty pass', async () => {
    const home = createFixtureHome()
    const fixture = fresh(home)
    const push = vi.fn<(state: AppState) => void>()

    try {
      const { invoke } = fixture.open(push)
      const boot = await invoke('app:state', undefined, TRUSTED_SENDER)
      if (!boot.ok) throw new Error(`boot state refused: ${boot.error.code}`)
      expect(boot.data.settings.agentSelection).toEqual([])
      expect(boot.data.availability.every((fact) => !fact.isAvailable)).toBe(true)

      await invoke('app:completeSetup', undefined, TRUSTED_SENDER)
      const completed = await settle(push, (state) => state.setupCompleted && state.scan !== null)

      expect(completed.settings.agentSelection).toEqual([])
      expect(completed.scan?.agents).toEqual([])
      expect(completed.scan?.generation).toBe(1)
      expect(logEvents(fixture.logFile).filter((event) => event.event === 'scan-start')).toHaveLength(1)
    } finally {
      fixture.dispose()
      home.dispose()
    }
  })

  it('lets the fourth-step scan finish instead of starting a second one on Finish', async () => {
    let release = (): void => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const home = createFixtureHome()
    home.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\ndescription: Ship it.\n---\n')
    const fixture = createCompositionFixture('agent-hub-setup-', {
      home,
      setupCompleted: false,
      turn: () => held,
    })
    const push = vi.fn<(state: AppState) => void>()

    try {
      const { invoke } = fixture.open(push)
      await expect(invoke('scan:start', undefined, TRUSTED_SENDER)).resolves.toEqual({ ok: true, data: null })

      const completion = invoke('app:completeSetup', undefined, TRUSTED_SENDER)
      release()
      await completion

      const completed = await settle(push, (state) => state.setupCompleted && state.scan !== null)
      expect(completed.scan?.generation).toBe(1)
      expect(logEvents(fixture.logFile).filter((event) => event.event === 'scan-start')).toHaveLength(1)
    } finally {
      release()
      fixture.dispose()
      home.dispose()
    }
  })

  it('starts one scan when skipping every step, so the end state converges', async () => {
    const home = createFixtureHome()
    const fixture = fresh(home)
    const push = vi.fn<(state: AppState) => void>()

    try {
      const { invoke } = fixture.open(push)

      await invoke('app:completeSetup', undefined, TRUSTED_SENDER)
      const completed = await settle(push, (state) => state.setupCompleted && state.scan !== null)

      expect(completed.scan?.generation).toBe(1)
      expect(completed.scan?.installations).toEqual([])
      expect(logEvents(fixture.logFile).filter((event) => event.event === 'scan-start')).toHaveLength(1)
    } finally {
      fixture.dispose()
      home.dispose()
    }
  })
})
