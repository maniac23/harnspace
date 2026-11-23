import { existsSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { AppState } from '../../src/shared/ipc/state'
import type { PreviewOutcome, WriteProgress } from '../../src/shared/write'
import { createCompositionFixture, TRUSTED_SENDER, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `ipc.md`'s plan lifetime, from the picker main owns to the state push that
 * proves the install: a preview returns a single-use id, execution consumes it,
 * ten minutes expires it, any import invalidates it, a conflicted plan has no
 * execute step, and progress is the journal's own states.
 *
 * Every path is inside a fixture home; the writable agent under test is
 * OpenCode, whose native skill source the install targets.
 */

const SOURCE = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  home.write(`${SOURCE}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
  home.write(`${SOURCE}/reference.md`, '# Reference\n')
  // OpenCode's own root exists, so the agent is available to the scan.
  home.write('.config/opencode/opencode.json', '{}')
  fixtures.push(home)
  return home
}

interface Harness {
  readonly composition: CompositionFixture
  readonly invoke: ReturnType<CompositionFixture['open']>['invoke']
  readonly pushes: AppState[]
  readonly progress: WriteProgress[]
}

const harnessFor = (home: FixtureHome, options: { readonly now?: () => Date } = {}): Harness => {
  const pushes: AppState[] = []
  const progress: WriteProgress[] = []
  const composition = createCompositionFixture('agent-hub-write-preview-', {
    home,
    pickDirectory: async () => home.home.resolve(SOURCE),
    pushWriteProgress: (entry) => progress.push(entry),
    ...(options.now === undefined ? {} : { now: options.now }),
  })
  compositions.push(composition)
  const { invoke } = composition.open((state) => pushes.push(state))
  return { composition, invoke, pushes, progress }
}

const preview = async (
  harness: Harness,
  input: Record<string, unknown> = { agentId: 'opencode' },
): Promise<PreviewOutcome> => {
  const reply = await harness.invoke('writes:previewInstall', input, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`preview refused: ${reply.error.code}`)
  return reply.data
}

const execute = async (harness: Harness, planId: string) => harness.invoke('writes:execute', { planId }, TRUSTED_SENDER)

const plannedOf = (outcome: PreviewOutcome) => {
  if (outcome.kind !== 'planned') throw new Error('the preview was expected to hold a plan')
  return outcome
}

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('the install preview', () => {
  it('asks main for the folder, returns a plan id, and never accepts a path', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    const outcome = plannedOf(await preview(harness))

    expect(outcome.planId).toMatch(/^plan_/)
    expect(outcome.plan).toMatchObject({
      kind: 'install',
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: home.home.resolve(TARGET),
      targetStatus: 'absent',
      fileCount: 2,
      conflicts: [],
    })
    expect(outcome.plan.otherReaders).toEqual([])
    expect(outcome.plan.warnings.map((warning) => warning.code)).toEqual(['source-parent-absent'])

    const refused = await harness.invoke(
      'writes:previewInstall',
      { agentId: 'opencode', path: home.home.resolve(SOURCE) },
      TRUSTED_SENDER,
    )
    expect(refused).toEqual({ ok: false, error: { code: 'invalid-request' } })
  })

  it('reports a dismissed picker as cancelled rather than as an error', async () => {
    const home = fixtureHome()
    const composition = createCompositionFixture('agent-hub-write-preview-', {
      home,
      pickDirectory: async () => null,
    })
    compositions.push(composition)
    const { invoke } = composition.open()

    await expect(invoke('writes:previewInstall', { agentId: 'opencode' }, TRUSTED_SENDER)).resolves.toEqual({
      ok: true,
      data: { kind: 'cancelled' },
    })
  })

  it('copies from an Installation’s own directory and never opens the picker', async () => {
    const home = fixtureHome()
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Already here.\n---\n')
    const picker = vi.fn(async () => home.home.resolve(SOURCE))
    const composition = createCompositionFixture('agent-hub-write-preview-', {
      home,
      pickDirectory: picker,
    })
    compositions.push(composition)
    const { invoke } = composition.open()

    const reply = await invoke(
      'writes:previewInstall',
      {
        agentId: 'opencode',
        from: { agentId: 'opencode', sourceId: 'skills-native', resourceName: 'deploy' },
      },
      TRUSTED_SENDER,
    )

    if (!reply.ok || reply.data.kind !== 'planned') throw new Error('the preview was expected to hold a plan')
    expect(picker).not.toHaveBeenCalled()
    expect(reply.data.plan.targetPath).toBe(home.home.resolve(TARGET))
    expect(reply.data.plan.conflicts.map((conflict) => conflict.code)).toEqual(['target-exists'])

    await expect(
      invoke(
        'writes:previewInstall',
        {
          agentId: 'opencode',
          from: { agentId: 'opencode', sourceId: 'skills-native', resourceName: 'gone' },
        },
        TRUSTED_SENDER,
      ),
    ).resolves.toEqual({ ok: false, error: { code: 'not-found' } })
  })
})

describe('the plan lifetime', () => {
  it('consumes a plan once, installs, and closes on the state push that makes it Managed', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    const { planId } = plannedOf(await preview(harness))

    await expect(execute(harness, planId)).resolves.toEqual({ ok: true, data: { status: 'committed', pruned: 0 } })

    expect(existsSync(home.home.resolve(TARGET))).toBe(true)
    expect(harness.pushes).not.toHaveLength(0)

    const installed = harness.pushes
      .at(-1)
      ?.scan?.installations.find(
        (installation) =>
          installation.agentId === 'opencode' &&
          installation.sourceId === 'skills-native' &&
          installation.name === 'deploy',
      )
    expect(installed).toMatchObject({
      status: 'managed',
      resolvedPath: home.home.resolve(TARGET),
      // A managed record stores the origin home-relative (`data.md`).
      managed: { origin: '~/.origins/deploy' },
    })

    await expect(execute(harness, planId)).resolves.toEqual({ ok: false, error: { code: 'plan-stale' } })
  })

  it('expires a plan ten minutes after it was made', async () => {
    const home = fixtureHome()
    let clock = new Date('2026-11-22T12:00:00.000Z')
    const harness = harnessFor(home, { now: () => clock })
    const { planId } = plannedOf(await preview(harness))

    clock = new Date('2026-11-22T12:10:00.000Z')

    await expect(execute(harness, planId)).resolves.toEqual({
      ok: false,
      error: { code: 'plan-stale' },
    })
    expect(existsSync(home.home.resolve(TARGET))).toBe(false)
  })

  it('invalidates an outstanding plan when a scan imports', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    const { planId } = plannedOf(await preview(harness))

    const watcher = harness.pushes.length

    await harness.invoke('scan:start', undefined, TRUSTED_SENDER)
    await vi.waitFor(() => {
      expect(harness.pushes.length).toBeGreaterThan(watcher)
    })

    await expect(execute(harness, planId)).resolves.toEqual({ ok: false, error: { code: 'plan-stale' } })
  })

  it('invalidates every other plan when a write starts', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    const first = plannedOf(await preview(harness))
    const second = plannedOf(await preview(harness))

    await expect(execute(harness, second.planId)).resolves.toEqual({
      ok: true,
      data: { status: 'committed', pruned: 0 },
    })
    await expect(execute(harness, first.planId)).resolves.toEqual({ ok: false, error: { code: 'plan-stale' } })
  })

  it('gives a conflicted plan no execute step at all, leaving the target untouched', async () => {
    const home = fixtureHome()
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Someone else.\n---\n')
    const harness = harnessFor(home)

    const outcome = plannedOf(await preview(harness))
    expect(outcome.plan.conflicts.map((conflict) => conflict.code)).toEqual(['target-exists'])
    expect(outcome.plan.fileCount).toBe(0)

    await expect(execute(harness, outcome.planId)).resolves.toEqual({ ok: false, error: { code: 'not-permitted' } })
    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toContain('Someone else.')
  })

  it('emits the journal’s own states as progress, one per step', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    const { planId } = plannedOf(await preview(harness))

    await execute(harness, planId)

    expect(harness.progress.map((entry) => entry.state)).toEqual([
      'planned',
      'backed-up',
      'staged',
      'swapped',
      'verified',
      'committed',
    ])
    expect(harness.progress.every((entry) => entry.planId === planId)).toBe(true)
    expect(harness.progress.every((entry) => entry.operation === 'install')).toBe(true)
  })
})
