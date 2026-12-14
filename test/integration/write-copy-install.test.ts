import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { adapters as registry } from '../../src/main/adapters/registry'
import { listBackups } from '../../src/main/write/backup'
import { planRemove } from '../../src/main/write/plan'
import { readersOf } from '../../src/main/write/readers'
import type { AppState } from '../../src/shared/ipc/state'
import type { PreviewOutcome } from '../../src/shared/write'
import { createCompositionFixture, TRUSTED_SENDER, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `skills-ux.md`'s `Install to another agent…`: the variant that copies an
 * existing Installation's own directory into a writable agent's native skill
 * source. The installation's files are the source, the origin a managed record
 * remembers is never read, and the write keeps its own plan, conflict check and
 * backup — so removing the Installation afterwards leaves the copy intact.
 *
 * Every path is inside a fixture home. OpenCode is the copy target under test;
 * the source Installation is Claude Code's own native skill.
 */

const SOURCE = '.claude/skills/deploy'
const DECOY_ORIGIN = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  home.write(`${SOURCE}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
  home.write(`${SOURCE}/reference.md`, '# Reference\n')
  // A directory the source Installation was once installed from; the copy must
  // not read it. Its content differs so the two cannot be confused.
  home.write(`${DECOY_ORIGIN}/SKILL.md`, '---\nname: deploy\ndescription: The old origin.\n---\n')
  home.write('.config/opencode/opencode.json', '{}')
  fixtures.push(home)
  return home
}

interface Harness {
  readonly composition: CompositionFixture
  readonly invoke: ReturnType<CompositionFixture['open']>['invoke']
  readonly writes: ReturnType<CompositionFixture['open']>['writes']
  readonly pushes: AppState[]
  readonly pickDirectory: ReturnType<typeof vi.fn>
}

const harnessFor = (home: FixtureHome): Harness => {
  const pushes: AppState[] = []
  const pickDirectory = vi.fn(async () => home.home.resolve(DECOY_ORIGIN))
  const composition = createCompositionFixture('harnspace-write-copy-', { home, pickDirectory })
  compositions.push(composition)
  const { invoke, writes } = composition.open((state) => pushes.push(state))
  return { composition, invoke, writes, pushes, pickDirectory }
}

const fromClaude = { agentId: 'claude-code', sourceId: 'skills-native', resourceName: 'deploy' }

const previewCopy = async (harness: Harness): Promise<PreviewOutcome> => {
  const reply = await harness.invoke('writes:previewInstall', { agentId: 'opencode', from: fromClaude }, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`preview refused: ${reply.error.code}`)
  return reply.data
}

const plannedOf = (outcome: PreviewOutcome) => {
  if (outcome.kind !== 'planned') throw new Error('the preview was expected to hold a plan')
  return outcome
}

const installationsOf = (state: AppState, agentId: 'claude-code' | 'opencode') =>
  state.scan?.installations.filter(
    (installation) =>
      installation.kind === 'skill' && installation.agentId === agentId && installation.name === 'deploy',
  ) ?? []

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('installing from another agent’s Installation', () => {
  it('copies the Installation’s directory, never the origin it remembers, and opens no picker', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    const outcome = plannedOf(await previewCopy(harness))

    expect(harness.pickDirectory).not.toHaveBeenCalled()
    expect(outcome.plan).toMatchObject({
      kind: 'install',
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      sourcePath: home.home.resolve(SOURCE),
      targetPath: home.home.resolve(TARGET),
      targetStatus: 'absent',
      fileCount: 2,
      conflicts: [],
    })
    // The managed record's origin is where the copy came from, not a path the
    // previous Installation was itself installed from.
    expect(outcome.plan.origin).toEqual({ kind: 'local-path', path: `~/${SOURCE}` })
  })

  it('writes its own backup and lands as Managed, independent of the source Installation', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    const { planId } = plannedOf(await previewCopy(harness))

    await expect(harness.invoke('writes:execute', { planId }, TRUSTED_SENDER)).resolves.toEqual({
      ok: true,
      data: { status: 'committed', pruned: 0 },
    })

    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toContain('Ship a release.')
    expect(existsSync(home.home.resolve(`${TARGET}/reference.md`))).toBe(true)

    const pushed = harness.pushes.at(-1)
    if (pushed === undefined) throw new Error('the follow-up scan pushed no state')
    expect(installationsOf(pushed, 'opencode').find((installation) => !installation.shadowedBy)).toMatchObject({
      sourceId: 'skills-native',
      resolvedPath: home.home.resolve(TARGET),
      status: 'managed',
      managed: { origin: `~/${SOURCE}` },
    })

    const backups = listBackups(join(harness.composition.file, '..', 'backups'))
    expect(backups).toHaveLength(1)
    expect(backups[0]).toMatchObject({
      operation: 'install',
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: TARGET,
      targetExisted: false,
      phase: 'after',
      fileCount: 2,
    })
  })

  it('blocks a copy whose target already holds the skill, with the source untouched', async () => {
    const home = fixtureHome()
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Someone else.\n---\n')
    const harness = harnessFor(home)

    const outcome = plannedOf(await previewCopy(harness))

    expect(outcome.plan.conflicts.map((conflict) => conflict.code)).toEqual(['target-exists'])
    expect(outcome.plan.fileCount).toBe(0)
    await expect(harness.invoke('writes:execute', { planId: outcome.planId }, TRUSTED_SENDER)).resolves.toEqual({
      ok: false,
      error: { code: 'not-permitted' },
    })
    expect(readFileSync(home.home.resolve(`${SOURCE}/SKILL.md`), 'utf8')).toContain('Ship a release.')
    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toContain('Someone else.')
  })

  it('keeps the copy when the source Installation is removed afterwards', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    const { planId } = plannedOf(await previewCopy(harness))

    await harness.invoke('writes:execute', { planId }, TRUSTED_SENDER)

    const installed = harness.pushes.at(-1)
    if (installed === undefined) throw new Error('the install pushed no state')
    const sourceScan = installed.scan
    if (sourceScan === null) throw new Error('the install pushed no scan')
    const source = installationsOf(installed, 'claude-code')[0]
    if (source === undefined) throw new Error('the source Installation is missing from the scan')

    const run = await harness.writes.remove(
      planRemove({
        home: home.home,
        agentId: source.agentId,
        sourceId: source.sourceId,
        resourceName: source.name,
        targetPath: source.resolvedPath,
        targetStatus: source.status,
        otherReaders: readersOf({
          adapters: registry.map((adapter) => adapter.descriptor),
          home: home.home,
          agentId: source.agentId,
          sourceId: source.sourceId,
          targetPath: source.resolvedPath,
        }),
      }),
    )

    expect(run.outcome.state).toBe('committed')
    expect(existsSync(home.home.resolve(SOURCE))).toBe(false)
    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toContain('Ship a release.')
    expect(existsSync(home.home.resolve(`${TARGET}/reference.md`))).toBe(true)

    const afterRemove = run.scan
    if (afterRemove === null) throw new Error('the remove must be followed by a scan')
    const copy = afterRemove.installations.find(
      (installation) =>
        installation.agentId === 'opencode' &&
        installation.sourceId === 'skills-native' &&
        installation.name === 'deploy',
    )
    expect(copy).toMatchObject({ status: 'managed', resolvedPath: home.home.resolve(TARGET) })
  })

  it('installs a linked Installation as a real folder named after the link', async () => {
    const home = fixtureHome()
    const referent = '.agents/skills/deploy-referent'
    rmSync(home.home.resolve(SOURCE), { recursive: true })
    home.write(`${referent}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n')
    home.write(`${referent}/reference.md`, '# Reference\n')
    const linkPath = home.home.resolve(SOURCE)
    mkdirSync(dirname(linkPath), { recursive: true })
    symlinkSync(home.home.resolve(referent), linkPath)

    const harness = harnessFor(home)
    const outcome = plannedOf(await previewCopy(harness))

    expect(outcome.plan).toMatchObject({
      targetPath: home.home.resolve(TARGET),
      sourcePath: home.home.resolve(referent),
      resourceName: 'deploy',
      fileCount: 2,
      conflicts: [],
    })
    expect(outcome.plan.origin).toEqual({ kind: 'local-path', path: `~/${referent}` })

    await expect(harness.invoke('writes:execute', { planId: outcome.planId }, TRUSTED_SENDER)).resolves.toEqual({
      ok: true,
      data: { status: 'committed', pruned: 0 },
    })

    expect(lstatSync(home.home.resolve(TARGET)).isSymbolicLink()).toBe(false)
    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toContain('Ship a release.')
    expect(existsSync(home.home.resolve(`${TARGET}/reference.md`))).toBe(true)
    expect(lstatSync(linkPath).isSymbolicLink()).toBe(true)

    const pushed = harness.pushes.at(-1)
    if (pushed === undefined) throw new Error('the install pushed no state')
    expect(installationsOf(pushed, 'opencode').find((installation) => !installation.shadowedBy)).toMatchObject({
      resolvedPath: home.home.resolve(TARGET),
      status: 'managed',
      managed: { origin: `~/${referent}` },
    })
  })
})
