import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { listBackups } from '../../src/main/write/backup'
import { readJournal } from '../../src/main/write/journal'
import { planInstall } from '../../src/main/write/plan'
import type { Caps } from '../../src/main/scan/caps'
import type { AppState } from '../../src/shared/ipc/state'
import type { ScanResult } from '../../src/shared/scan'
import { createCompositionFixture, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `write-path.md`'s install sequence, from the plan a preview shows to the scan
 * that makes its result visible. Every path is inside a fixture home; the one
 * agent under test is OpenCode, the first writable adapter.
 */

const SOURCE = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  fixtures.push(home)
  return home
}

const writeSourceSkill = (home: FixtureHome): void => {
  home.write(`${SOURCE}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
  home.write(`${SOURCE}/reference.md`, '# Reference\n')
}

const planFor = (home: FixtureHome, caps?: Caps) =>
  planInstall({
    home: home.home,
    agentId: 'opencode',
    sourceId: 'skills-native',
    resourceName: 'deploy',
    sourcePath: home.home.resolve(SOURCE),
    targetPath: home.home.resolve(TARGET),
    targetStatus: 'absent',
    ...(caps === undefined ? {} : { caps }),
  })

const backupsOf = (composition: CompositionFixture) => listBackups(join(dirname(composition.file), 'backups'))

const rowOf = (scan: ScanResult) =>
  scan.installations.find(
    (installation) =>
      installation.agentId === 'opencode' &&
      installation.sourceId === 'skills-native' &&
      installation.name === 'deploy',
  )

const installationOf = (state: AppState) =>
  state.scan?.installations.find(
    (installation) =>
      installation.agentId === 'opencode' &&
      installation.sourceId === 'skills-native' &&
      installation.name === 'deploy',
  )

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const home of fixtures.splice(0)) home.dispose()
})

describe('installing a skill into OpenCode', () => {
  it('warns that an absent native skill source will be created, and does not block the install', () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')

    const plan = planFor(home)

    expect(plan.conflicts).toEqual([])
    expect(plan.warnings).toEqual([
      {
        code: 'source-parent-absent',
        message: expect.stringContaining('.config/opencode/skills'),
      },
    ])
  })

  it('says nothing about creation when the target directory already exists', () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/skills/.keep', '')
    home.write('.config/opencode/opencode.json', '{}')

    expect(planFor(home).warnings).toEqual([])
  })

  it('warns at plan time when the source is over the file cap', () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/skills/.keep', '')
    home.write('.config/opencode/opencode.json', '{}')

    const plan = planFor(home, { maxEntries: 100, maxFiles: 1, maxFileBytes: 1024 * 1024 })

    expect(plan.warnings).toEqual([expect.objectContaining({ code: 'near-cap' })])
    expect(plan.conflicts).toEqual([])
  })

  it('blocks an install whose name is already present in the target', () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Someone else.\n---\n')

    const plan = planFor(home)

    expect(plan.conflicts.map((conflict) => conflict.code)).toEqual(['target-exists'])
    expect(plan.warnings).toEqual([])
    expect(plan.expectedSourceHash).toBeUndefined()
  })

  it('refuses to execute a blocked plan rather than treating it as a bug', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Someone else.\n---\n')
    const composition = createCompositionFixture('agent-hub-write-install-', { home })
    compositions.push(composition)

    const { writes } = composition.open()

    await expect(writes.install(planFor(home))).rejects.toMatchObject({ code: 'not-permitted' })
    expect(existsSync(home.home.resolve(TARGET))).toBe(true)
  })

  it('reports a taken name as a blocked plan from the harness, touching nothing', () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Someone else.\n---\n')
    const dataDir = join(home.root, 'harness-data')

    const child = spawnSync(
      join(process.cwd(), 'node_modules', '.bin', 'tsx'),
      [
        join(process.cwd(), 'scripts', 'write-install.ts'),
        '--agent',
        'opencode',
        '--from',
        home.home.resolve(SOURCE),
        '--home',
        home.root,
        '--data',
        dataDir,
      ],
      { encoding: 'utf8' },
    )

    expect(child.status).toBe(2)
    const output = JSON.parse(child.stdout) as { status: string; conflicts: { code: string }[] }
    expect(output.status).toBe('blocked')
    expect(output.conflicts.map((conflict) => conflict.code)).toEqual(['target-exists'])
    expect(existsSync(join(home.root, 'harness-data', 'backups'))).toBe(false)
  })

  it('runs the follow-up scan, shows the target as Managed and lists the backup', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = createCompositionFixture('agent-hub-write-install-', {
      home,
      now: () => new Date('2026-11-22T10:00:00.000Z'),
    })
    compositions.push(composition)

    const push = vi.fn<(state: AppState) => void>()
    const { db, writes } = composition.open(push)

    const run = await writes.install(planFor(home))

    expect(run.outcome.state).toBe('committed')
    expect(readJournal(db, run.outcome.journalId)?.state).toBe('committed')
    if (run.scan === null) throw new Error('a committed install must be followed by a scan')
    expect(rowOf(run.scan)).toMatchObject({ name: 'deploy', status: 'managed' })

    // The import is what pushes the newer whole state, and the same row is in it.
    const pushed = push.mock.calls.at(-1)?.[0]
    if (pushed === undefined) throw new Error('the follow-up scan pushed no state')
    expect(installationOf(pushed)?.status).toBe('managed')

    const backups = backupsOf(composition)
    expect(backups).toHaveLength(1)
    expect(backups[0]).toMatchObject({
      operation: 'install',
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: TARGET,
      targetExisted: false,
      status: 'managed',
      phase: 'after',
      fileCount: 2,
    })
    expect(existsSync(home.home.resolve(TARGET))).toBe(true)
  })

  it('aborts a source changed after planning, with the target untouched and no record written', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = createCompositionFixture('agent-hub-write-install-', { home })
    compositions.push(composition)

    const { db, writes } = composition.open()

    const plan = planFor(home)
    home.write(`${SOURCE}/SKILL.md`, '---\nname: deploy\ndescription: Edited after planning.\n---\n')

    const run = await writes.install(plan)

    expect(run.outcome.state).toBe('failed')
    expect(readJournal(db, run.outcome.journalId)?.failure?.code).toBe('source-changed')
    expect(run.scan).toBeNull()
    expect(existsSync(home.home.resolve(TARGET))).toBe(false)
    expect(db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()).toEqual({ count: 0 })
  })

  it('runs from the headless harness and prints the journal, backup and Managed row', () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const dataDir = join(home.root, 'harness-data')

    const child = spawnSync(
      join(process.cwd(), 'node_modules', '.bin', 'tsx'),
      [
        join(process.cwd(), 'scripts', 'write-install.ts'),
        '--agent',
        'opencode',
        '--from',
        home.home.resolve(SOURCE),
        '--home',
        home.root,
        '--data',
        dataDir,
      ],
      { encoding: 'utf8' },
    )

    expect(child.status).toBe(0)
    const output = JSON.parse(child.stdout) as {
      status: string
      target: string
      warnings: { code: string }[]
      journal: { state: string } | null
      backups: unknown[]
      installation: { status: string } | null
    }

    expect(output.status).toBe('committed')
    expect(output.target).toBe(`~/${TARGET}`)
    expect(output.warnings.map((warning) => warning.code)).toEqual(['source-parent-absent'])
    expect(output.journal?.state).toBe('committed')
    expect(output.backups).toHaveLength(1)
    expect(output.installation?.status).toBe('managed')
    expect(existsSync(home.home.resolve(TARGET))).toBe(true)
  })
})
