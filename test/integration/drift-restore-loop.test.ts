import { readFileSync, rmSync, writeFileSync } from 'node:fs'

import { afterEach, describe, expect, it } from 'vitest'

import { deriveAttentionSurface } from '../../src/renderer/src/derive/attention'
import type { AppState } from '../../src/shared/ipc/state'
import {
  createBridgeHarness,
  installThroughBridge,
  plannedOf,
  rescan,
  stateOf,
  type BridgeHarness,
} from '../support/bridge-harness'
import { TRUSTED_SENDER, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * The loop the product is named for (`docs/product/plan.md`, M5 demo 2):
 * install, edit by hand, see Drifted in attention, restore the install's own
 * backup, be Managed again — with the drifted files named before the restore is
 * confirmed, and the restore itself retained as a backup.
 */

const SOURCE = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'
const SKILL = '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n'
const REFERENCE = '# Reference\n'

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  home.write(`${SOURCE}/SKILL.md`, SKILL)
  home.write(`${SOURCE}/reference.md`, REFERENCE)
  home.write('.config/opencode/opencode.json', '{}')
  fixtures.push(home)
  return home
}

const harnessFor = (home: FixtureHome): BridgeHarness => {
  const { composition, harness } = createBridgeHarness({
    prefix: 'agent-hub-drift-restore-',
    home,
    pickDirectory: async () => home.home.resolve(SOURCE),
    now: () => new Date('2026-11-23T12:00:00.000Z'),
  })
  compositions.push(composition)
  return harness
}

const installBackupOf = (state: AppState) => {
  const backup = state.backups.find(
    (candidate) => candidate.usable && candidate.operation === 'install' && candidate.resourceName === 'deploy',
  )
  if (backup === undefined) throw new Error('the install left no usable backup')
  return backup
}

const installationOf = (state: AppState) =>
  state.scan?.installations.find(
    (installation) =>
      installation.kind === 'skill' && installation.agentId === 'opencode' && installation.sourceId === 'skills-native',
  )

const previewRestore = async (harness: BridgeHarness, backupId: string) => {
  const reply = await harness.invoke('writes:previewRestore', { backupId }, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`restore preview refused: ${reply.error.code}`)
  return plannedOf(reply.data)
}

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('the drift and restore loop', () => {
  it('marks a hand-edited managed skill Drifted in attention, restores it and retains the restore as a backup', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    await installThroughBridge(harness, 'opencode')
    const managed = await stateOf(harness)
    expect(installationOf(managed)?.status).toBe('managed')
    expect(deriveAttentionSurface(managed.scan, managed.adapters)).toEqual({ kind: 'clear' })

    // Edit by hand. The next scan is where drift becomes observable.
    writeFileSync(home.home.resolve(`${TARGET}/SKILL.md`), SKILL.replace('Ship a release.', 'Edited by hand.'))
    const drifted = await rescan(harness)

    expect(installationOf(drifted)?.status).toBe('drifted')
    const attention = deriveAttentionSurface(drifted.scan, drifted.adapters)
    expect(attention.kind).toBe('conditions')
    if (attention.kind !== 'conditions') return
    expect(attention.rows).toEqual([
      expect.objectContaining({ name: 'deploy', status: 'drifted', agentId: 'opencode' }),
    ])

    const planned = await previewRestore(harness, installBackupOf(drifted).id)
    expect(planned.plan.warnings.map((warning) => warning.code)).toContain('restore-file-drifted')
    expect(planned.plan.restore?.replacedPaths).toContain('SKILL.md')

    const executed = await harness.invoke('writes:execute', { planId: planned.planId }, TRUSTED_SENDER)
    expect(executed).toMatchObject({ ok: true, data: { status: 'committed' } })

    const restored = await stateOf(harness)
    expect(installationOf(restored)?.status).toBe('managed')
    expect(deriveAttentionSurface(restored.scan, restored.adapters)).toEqual({ kind: 'clear' })
    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toBe(SKILL)

    // The restore itself is a backup in the list, and it is reversible.
    expect(restored.backups.map((candidate) => (candidate.usable ? candidate.operation : null))).toContain('restore')
  })

  it('restores a Broken Installation and recreates the paths that disappeared', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    await installThroughBridge(harness, 'opencode')

    // Break the managed copy: unparseable frontmatter, and a file removed.
    writeFileSync(home.home.resolve(`${TARGET}/SKILL.md`), '---\nname: deploy\ndescription: "unterminated\n---\n')
    rmSync(home.home.resolve(`${TARGET}/reference.md`))
    const broken = await rescan(harness)
    expect(installationOf(broken)?.status).toBe('broken')

    const planned = await previewRestore(harness, installBackupOf(broken).id)
    expect(planned.plan.restore?.replacedPaths).toContain('SKILL.md')
    expect(planned.plan.restore?.createdPaths).toContain('reference.md')

    const executed = await harness.invoke('writes:execute', { planId: planned.planId }, TRUSTED_SENDER)
    expect(executed).toMatchObject({ ok: true, data: { status: 'committed' } })

    const restored = await stateOf(harness)
    expect(installationOf(restored)?.status).toBe('managed')
    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toBe(SKILL)
    expect(readFileSync(home.home.resolve(`${TARGET}/reference.md`), 'utf8')).toBe(REFERENCE)
  })
})
