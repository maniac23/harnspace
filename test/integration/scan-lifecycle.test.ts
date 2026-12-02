import { chmodSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { importScan, readIndex } from '../../src/main/db/importer'
import { DEFAULT_CAPS, type Caps } from '../../src/main/scan/caps'
import { scan } from '../../src/main/scan/scan'
import type { AppState } from '../../src/shared/ipc/state'
import type { ScanProgress } from '../../src/shared/ipc/events'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'
import { logEvents, TRUSTED_SENDER, createCompositionFixture, type CompositionFixture } from '../support/composition'

/**
 * The schedule and the two scan channels, through the composition the launch
 * builds: progress per (agent, source), cancellation that discards, the
 * conflict rule, a selection that scopes the next pass, and the generation
 * guard. The scan itself is asserted in the scan suites; this is the wiring the
 * renderer and Setup talk to.
 */

const homes: FixtureHome[] = []
const fixtures: CompositionFixture[] = []
const restores: (() => void)[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  homes.push(home)
  return home
}

const compositionOver = (
  home: FixtureHome,
  options: { turn?: () => Promise<void>; setupCompleted?: boolean; caps?: Caps } = {},
) => {
  const fixture = createCompositionFixture('harnspace-lifecycle-', {
    home,
    now: () => new Date('2026-11-21T10:00:00.000Z'),
    ...options,
  })
  fixtures.push(fixture)
  return fixture
}

const writeSkill = (home: FixtureHome, directory: string, name: string): void => {
  home.write(`${directory}/skills/${name}/SKILL.md`, `---\nname: ${name}\ndescription: ${name}.\n---\n\n# ${name}\n`)
}

/** A home with one skill each for Claude Code and Codex. */
const twoAgentHome = (): FixtureHome => {
  const home = fixtureHome()
  writeSkill(home, '.claude', 'deploy')
  home.write('.codex/config.toml', '')
  writeSkill(home, '.agents', 'deploy')
  return home
}

const stateOf = (push: { mock: { calls: unknown[][] } }): AppState => {
  const state = push.mock.calls.at(-1)?.[0] as AppState | undefined
  if (state === undefined) throw new Error('nothing was pushed')
  return state
}

/** The scan a settings-triggered pass lands asynchronously; the reply does not wait for it. */
const waitForScan = async (push: { mock: { calls: unknown[][] } }, generation: number): Promise<AppState> => {
  await vi.waitFor(() => {
    expect(stateOf(push).scan?.generation).toBe(generation)
  })
  return stateOf(push)
}

/** A gate the test holds until it wants a checkpoint to pass. */
const gate = (): { turn: () => Promise<void>; release: () => void } => {
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  return { turn: () => held, release: () => release() }
}

/**
 * The same gate, but the first `allowedTurns` checkpoints pass: it lets a pass
 * read a source and emit progress before it is held, so a cancel proves it stops
 * a pass in flight rather than one that never started.
 */
/** A caps object whose first read starts throwing, so a pass fails after passing once. */
const mutableCaps = (): { caps: Caps; fail: () => void } => {
  let isFailing = false
  return {
    caps: {
      get maxEntries() {
        if (isFailing) throw new Error('forced scan failure')
        return DEFAULT_CAPS.maxEntries
      },
      get maxFiles() {
        return DEFAULT_CAPS.maxFiles
      },
      get maxFileBytes() {
        return DEFAULT_CAPS.maxFileBytes
      },
    },
    fail: () => {
      isFailing = true
    },
  }
}

const gateAfter = (allowedTurns: number): { turn: () => Promise<void>; release: () => void } => {
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  let turns = 0
  return {
    turn: () => {
      turns += 1
      return turns <= allowedTurns ? Promise.resolve() : held
    },
    release: () => release(),
  }
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const fixture of fixtures.splice(0)) fixture.dispose()
  for (const home of homes.splice(0)) home.dispose()
})

describe('a scan that can be watched', () => {
  it('streams one progress event per (agent, source) and ends on the state push', async () => {
    const home = fixtureHome()
    writeSkill(home, '.claude', 'deploy')

    const push = vi.fn<(state: AppState) => void>()
    const pushProgress = vi.fn<(progress: ScanProgress) => void>()
    const { invoke } = compositionOver(home).open(push, pushProgress)

    const started = await invoke('scan:start', undefined, TRUSTED_SENDER)
    expect(started).toEqual({ ok: true, data: null })

    // The reply means "started"; completion is the state push.
    await waitForScan(push, 2)

    // Claude Code is the only available agent, and it has three sources.
    expect(pushProgress.mock.calls.map(([progress]) => progress)).toEqual([
      { generation: 2, agentId: 'claude-code', sourceId: 'skills-native', index: 1, total: 3 },
      { generation: 2, agentId: 'claude-code', sourceId: 'plugins-root', index: 2, total: 3 },
      { generation: 2, agentId: 'claude-code', sourceId: 'mcp-native', index: 3, total: 3 },
    ])

    // Completion is the push, never a final progress event.
    expect(push).toHaveBeenCalledTimes(1)
    expect(stateOf(push).scan?.counters.sourcesRead).toBe(1)
  })

  it('keeps the last good scan in state when a pass throws', async () => {
    const home = fixtureHome()
    writeSkill(home, '.claude', 'deploy')

    const { caps, fail } = mutableCaps()
    const push = vi.fn<(state: AppState) => void>()
    const fixture = compositionOver(home, { caps })
    const { db, invoke } = fixture.open(push)
    expect(readIndex(db)?.generation).toBe(1)

    fail()
    await expect(invoke('scan:start', undefined, TRUSTED_SENDER)).resolves.toEqual({ ok: true, data: null })

    await vi.waitFor(() => {
      expect(stateOf(push).lastScanOutcome).toEqual({ kind: 'failed', generation: 2, code: 'scan-failed' })
    })

    const failed = stateOf(push)
    expect(failed.scan?.generation).toBe(1)
    expect(readIndex(db)?.generation).toBe(1)
    const events = logEvents(fixture.logFile)
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ event: 'scan-failed', generation: 2, code: 'scan-failed' }),
        expect.objectContaining({ event: 'handler-error', channel: 'scan' }),
      ]),
    )
    const failedEvent = events.find((event) => event.event === 'scan-failed')
    expect(failedEvent).not.toHaveProperty('message')
    expect(failedEvent).not.toHaveProperty('path')
  })

  it('keeps an outstanding write plan after a failed pass', async () => {
    const home = fixtureHome()
    writeSkill(home, '.claude', 'deploy')
    home.write('.config/opencode/opencode.json', '{}')

    const { caps, fail } = mutableCaps()
    const push = vi.fn<(state: AppState) => void>()
    const { invoke } = compositionOver(home, { caps }).open(push)

    const preview = await invoke(
      'writes:previewInstall',
      {
        agentId: 'opencode',
        from: { agentId: 'claude-code', sourceId: 'skills-native', resourceName: 'deploy' },
      },
      TRUSTED_SENDER,
    )
    if (!preview.ok || preview.data.kind !== 'planned') throw new Error('the preview did not hold a plan')

    fail()
    await invoke('scan:start', undefined, TRUSTED_SENDER)
    await vi.waitFor(() => {
      expect(stateOf(push).lastScanOutcome).toEqual({ kind: 'failed', generation: 2, code: 'scan-failed' })
    })

    await expect(invoke('writes:execute', { planId: preview.data.planId }, TRUSTED_SENDER)).resolves.toMatchObject({
      ok: true,
      data: { status: 'committed' },
    })
  })

  it('clears a failed outcome before an index reset rebuilds', async () => {
    const home = fixtureHome()
    writeSkill(home, '.claude', 'deploy')

    const { caps, fail } = mutableCaps()
    const push = vi.fn<(state: AppState) => void>()
    const { invoke } = compositionOver(home, { caps }).open(push)

    fail()
    await invoke('scan:start', undefined, TRUSTED_SENDER)
    await vi.waitFor(() => {
      expect(stateOf(push).lastScanOutcome?.kind).toBe('failed')
    })

    await invoke('app:resetIndex', undefined, TRUSTED_SENDER)

    const reset = push.mock.calls.map(([state]) => state as AppState).find((state) => state.scan === null)
    expect(reset?.lastScanOutcome).toBeNull()
  })

  it('resolves a cancel when no scan is running', async () => {
    const { invoke } = compositionOver(fixtureHome()).open()

    await expect(invoke('scan:cancel', undefined, TRUSTED_SENDER)).resolves.toEqual({ ok: true, data: null })
  })
})

describe('a scan that can be stopped', () => {
  it('emits nothing further, pushes nothing and leaves the index as it was', async () => {
    const home = fixtureHome()
    writeSkill(home, '.claude', 'deploy')

    // Let the pass read one source and report it, so this cancels a pass in
    // flight rather than one that never started.
    const held = gateAfter(1)
    const push = vi.fn<(state: AppState) => void>()
    const pushProgress = vi.fn<(progress: ScanProgress) => void>()
    const fixture = compositionOver(home, { turn: held.turn })
    const { db, invoke } = fixture.open(push, pushProgress)

    await expect(invoke('scan:start', undefined, TRUSTED_SENDER)).resolves.toEqual({ ok: true, data: null })
    await vi.waitFor(() => expect(pushProgress).toHaveBeenCalledTimes(1))

    const cancelling = invoke('scan:cancel', undefined, TRUSTED_SENDER)
    held.release()
    await expect(cancelling).resolves.toEqual({ ok: true, data: null })

    expect(pushProgress).toHaveBeenCalledTimes(1)
    expect(pushProgress.mock.calls[0]?.[0]).toMatchObject({ sourceId: 'skills-native', index: 1, total: 3 })
    expect(push).not.toHaveBeenCalled()
    expect(readIndex(db)).toMatchObject({ generation: 1 })

    const cancelled = logEvents(fixture.logFile).filter((record) => record.event === 'scan-cancel')
    expect(cancelled).toEqual([expect.objectContaining({ generation: 2 })])
  })

  it('never queues: a second scan:start while one runs is a conflict', async () => {
    const held = gate()
    const push = vi.fn<(state: AppState) => void>()
    const { invoke } = compositionOver(fixtureHome(), { turn: held.turn }).open(push)

    const first = await invoke('scan:start', undefined, TRUSTED_SENDER)
    const second = await invoke('scan:start', undefined, TRUSTED_SENDER)
    held.release()

    expect(second).toEqual({ ok: false, error: { code: 'conflict' } })
    expect(first).toEqual({ ok: true, data: null })

    // Let the held pass settle before the fixture closes its database.
    await waitForScan(push, 2)
  })

  it('refuses a slow pass that would overwrite a newer import', async () => {
    const home = fixtureHome()
    writeSkill(home, '.claude', 'deploy')

    const held = gate()
    const push = vi.fn<(state: AppState) => void>()
    const fixture = compositionOver(home, { turn: held.turn })
    const { db, invoke } = fixture.open(push)

    await invoke('scan:start', undefined, TRUSTED_SENDER)

    // A newer truth than the pass in flight, as a completed write's scan would be.
    const newer = scan({
      home: home.home,
      selection: ['claude-code'],
      baseline: [],
      generation: 5,
      now: () => new Date('2026-11-21T11:00:00.000Z'),
    })
    expect(importScan(db, newer).imported).toBe(true)

    held.release()
    await vi.waitFor(() =>
      expect(logEvents(fixture.logFile).some((record) => record.event === 'import-stale-generation')).toBe(true),
    )

    expect(readIndex(db)?.generation).toBe(5)
    expect(push).not.toHaveBeenCalled()
    expect(logEvents(fixture.logFile)).toContainEqual(
      expect.objectContaining({ event: 'import-stale-generation', generation: 2, stored: 5 }),
    )
  })
})

describe('a scan scoped to the selection, without a restart', () => {
  it('reads only selected agents and returns to them when re-enabled', async () => {
    const home = twoAgentHome()
    const push = vi.fn<(state: AppState) => void>()
    const { invoke } = compositionOver(home).open(push)

    const completed = await invoke('app:completeSetup', undefined, TRUSTED_SENDER)
    expect(completed).toEqual({ ok: true, data: null })
    expect(stateOf(push).setupCompleted).toBe(true)

    // Make the deselected agent's source unreadable: if it were read at all it
    // would contribute a `source-unreadable` problem.
    const claudeSkills = home.home.resolve('.claude/skills')
    chmodSync(claudeSkills, 0o000)
    restores.push(() => chmodSync(claudeSkills, 0o755))

    await expect(invoke('settings:set', { agentSelection: ['codex'] }, TRUSTED_SENDER)).resolves.toEqual({
      ok: true,
      data: null,
    })

    const scoped = await waitForScan(push, 2)
    expect(scoped.scan?.agents.map((agent) => agent.agentId)).toEqual(['codex'])
    expect(scoped.scan?.installations.every((installation) => installation.agentId === 'codex')).toBe(true)
    expect(scoped.scan?.agents[0]?.counts.skill).toBe(1)
    expect(scoped.scan?.problems).toEqual([])

    chmodSync(claudeSkills, 0o755)

    await invoke('settings:set', { agentSelection: ['claude-code', 'codex'] }, TRUSTED_SENDER)

    const restored = await waitForScan(push, 3)
    expect(restored.scan?.agents.map((agent) => agent.agentId)).toEqual(['claude-code', 'codex'])
    expect(restored.scan?.agents[0]?.counts.skill).toBe(1)
  })

  it('starts nothing on a selection change before Setup completes', async () => {
    const home = twoAgentHome()
    const push = vi.fn<(state: AppState) => void>()
    const { invoke } = compositionOver(home, { setupCompleted: false }).open(push)

    await invoke('settings:set', { agentSelection: ['codex'] }, TRUSTED_SENDER)

    // The settings push is the only one, and no scan has read anything yet.
    expect(push).toHaveBeenCalledTimes(1)
    expect(stateOf(push).scan).toBeNull()
  })

  it('discards a pass holding the old selection when the selection changes', async () => {
    const home = twoAgentHome()
    const held = gate()
    const push = vi.fn<(state: AppState) => void>()
    const progress = vi.fn<(progress: ScanProgress) => void>()
    const fixture = compositionOver(home, { turn: held.turn })
    const { invoke } = fixture.open(push, progress)

    await invoke('app:completeSetup', undefined, TRUSTED_SENDER)

    await invoke('scan:start', undefined, TRUSTED_SENDER)
    await invoke('settings:set', { agentSelection: ['codex'] }, TRUSTED_SENDER)
    held.release()

    const final = await waitForScan(push, 2)
    expect(final.settings.agentSelection).toEqual(['codex'])
    expect(final.scan?.agents.map((agent) => agent.agentId)).toEqual(['codex'])
    expect(final.scan?.installations.map((installation) => installation.agentId)).toEqual(['codex'])

    // The cancelled pass emitted no progress; only the pass for the new
    // selection did.
    expect(progress.mock.calls.length).toBeGreaterThan(0)
    expect(progress.mock.calls.every(([event]) => event.agentId === 'codex')).toBe(true)
  })
})

describe('a reset while a scan runs', () => {
  it('supersedes the running pass and rebuilds the index from the same files', async () => {
    const home = fixtureHome()
    writeSkill(home, '.claude', 'deploy')

    const held = gate()
    const push = vi.fn<(state: AppState) => void>()
    const fixture = compositionOver(home, { turn: held.turn })
    const { db, invoke } = fixture.open(push)

    const starting = invoke('scan:start', undefined, TRUSTED_SENDER)
    const resetting = invoke('app:resetIndex', undefined, TRUSTED_SENDER)
    held.release()

    await expect(starting).resolves.toEqual({ ok: true, data: null })
    await expect(resetting).resolves.toEqual({ ok: true, data: null })

    expect(readIndex(db)).toMatchObject({ generation: 1, counters: { sourcesRead: 1 } })
    expect(stateOf(push).scan?.counters.sourcesRead).toBe(1)
  })
})
