import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { adapters as registry } from '../../src/main/adapters/registry'
import { readIndex } from '../../src/main/db/importer'
import { listBackups } from '../../src/main/write/backup'
import { readJournal } from '../../src/main/write/journal'
import { planRemove } from '../../src/main/write/plan'
import { readersOf } from '../../src/main/write/readers'
import type { WriteService } from '../../src/main/write/service'
import type { AgentId } from '../../src/shared/agents'
import type { AppState } from '../../src/shared/ipc/state'
import type { Installation, ScanResult } from '../../src/shared/scan'
import type { PreviewOutcome } from '../../src/shared/write'
import { createCompositionFixture, TRUSTED_SENDER, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `~/.agents/skills` is Codex's native skill source and a compatibility source
 * for OpenCode, Cursor and Copilot, so one install there is one set of files and
 * four Installations: Managed for Codex, Detected for the three readers. #39 is
 * the third writer and that fan-out, named before the write and recorded on the
 * way out. Attribution beyond "every agent that loads it" stays deferred.
 *
 * Every path is inside a fixture home; nothing here can reach a real `.agents`.
 */

const SOURCE = '.origins/deploy'
const NEUTRAL = '.agents/skills/deploy'
const OPENCODE_NATIVE = '.config/opencode/skills/other'

/** The three compatibility sources that resolve to `~/.agents/skills`. */
const NEUTRAL_READERS = [
  { agentId: 'copilot-vscode', sourceId: 'skills-compat-agents', availability: 'available' },
  { agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'available' },
  { agentId: 'opencode', sourceId: 'skills-compat-agents', availability: 'available' },
] as const

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  home.write(`${SOURCE}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
  home.write(`${SOURCE}/reference.md`, '# Reference\n')

  // Every agent that reads the neutral directory is available, or its sources
  // are never read and the fan-out cannot be observed.
  home.write('.codex/.keep', '')
  home.write('.cursor/.keep', '')
  home.write('.copilot/.keep', '')
  home.write('.config/opencode/opencode.json', '{}')

  fixtures.push(home)
  return home
}

interface Harness {
  readonly composition: CompositionFixture
  readonly db: Database
  readonly invoke: ReturnType<CompositionFixture['open']>['invoke']
  readonly writes: WriteService
  readonly pushes: AppState[]
}

const harnessFor = (home: FixtureHome): Harness => {
  const pushes: AppState[] = []
  const composition = createCompositionFixture('agent-hub-write-neutral-', {
    home,
    pickDirectory: async () => home.home.resolve(SOURCE),
  })
  compositions.push(composition)

  const { db, invoke, writes } = composition.open((state) => pushes.push(state))
  return { composition, db, invoke, writes, pushes }
}

const preview = async (harness: Harness): Promise<PreviewOutcome> => {
  const reply = await harness.invoke('writes:previewInstall', { agentId: 'codex' }, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`preview refused: ${reply.error.code}`)
  return reply.data
}

const plannedOf = (outcome: PreviewOutcome) => {
  if (outcome.kind !== 'planned') throw new Error('the preview was expected to hold a plan')
  return outcome
}

const execute = async (harness: Harness, planId: string) => harness.invoke('writes:execute', { planId }, TRUSTED_SENDER)

const scanOf = (harness: Harness): ScanResult => {
  const scan = harness.pushes.at(-1)?.scan
  if (scan === undefined || scan === null) throw new Error('the write pushed no scan')
  return scan
}

const rowsAt = (scan: ScanResult | null, path: string): Installation[] =>
  scan?.installations.filter((installation) => installation.resolvedPath === path) ?? []

const managedCount = (db: Database): unknown => db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()

const backupsOf = (composition: CompositionFixture) => listBackups(join(dirname(composition.file), 'backups'))

const installDeploy = async (home: FixtureHome): Promise<{ harness: Harness; scan: ScanResult }> => {
  const harness = harnessFor(home)
  const { planId } = plannedOf(await preview(harness))

  await expect(execute(harness, planId)).resolves.toEqual({ ok: true, data: { status: 'committed', pruned: 0 } })

  return { harness, scan: scanOf(harness) }
}

const removePlanFor = (home: FixtureHome, db: Database, target: string, agentId: AgentId, sourceId: string) => {
  const scan = readIndex(db)
  const targetPath = home.home.resolve(target)
  const row = scan?.installations.find(
    (installation) => installation.agentId === agentId && installation.resolvedPath === targetPath,
  )

  return planRemove({
    home: home.home,
    agentId,
    sourceId,
    resourceName: row?.name ?? 'deploy',
    targetPath,
    targetStatus: row?.status ?? 'detected',
    otherReaders: readersOf({
      adapters: registry.map((adapter) => adapter.descriptor),
      home: home.home,
      agentId,
      sourceId,
      targetPath,
    }),
  })
}

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const home of fixtures.splice(0)) home.dispose()
})

describe('one install into the neutral directory', () => {
  it('names the other agents before the write and lands as one Managed and three Detected', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    const outcome = plannedOf(await preview(harness))

    expect(outcome.plan).toMatchObject({
      kind: 'install',
      agentId: 'codex',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: home.home.resolve(NEUTRAL),
      targetStatus: 'absent',
      fileCount: 2,
      conflicts: [],
    })
    expect(outcome.plan.warnings.map((warning) => warning.code)).toEqual(['source-parent-absent'])
    expect(outcome.plan.otherReaders).toEqual(NEUTRAL_READERS)

    await expect(execute(harness, outcome.planId)).resolves.toEqual({
      ok: true,
      data: { status: 'committed', pruned: 0 },
    })

    expect(readFileSync(home.home.resolve(`${NEUTRAL}/SKILL.md`), 'utf8')).toContain('Ship a release.')
    expect(existsSync(home.home.resolve(`${NEUTRAL}/reference.md`))).toBe(true)

    const scan = scanOf(harness)
    const rows = rowsAt(scan, home.home.resolve(NEUTRAL))
    expect(rows).toHaveLength(4)
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ agentId: 'codex', sourceId: 'skills-native', role: 'native', status: 'managed' }),
        ...NEUTRAL_READERS.map(({ agentId, sourceId }) =>
          expect.objectContaining({ agentId, sourceId, role: 'compat', status: 'detected' }),
        ),
      ]),
    )
    expect(rows.find((row) => row.agentId === 'codex')?.managed).toMatchObject({ origin: `~/${SOURCE}` })

    // One parsed resource backs all four rows; Claude Code does not read this
    // directory, so attribution stays inside the agents that load it.
    const resources = scan.resources.filter((resource) => resource.path === `~/${NEUTRAL}`)
    expect(resources).toHaveLength(1)
    expect(resources[0]?.files?.map((file) => file.path)).toEqual([
      `~/${NEUTRAL}/SKILL.md`,
      `~/${NEUTRAL}/reference.md`,
    ])
    expect(rows.some((row) => row.agentId === 'claude-code')).toBe(false)

    expect(managedCount(harness.db)).toEqual({ count: 1 })
    expect(backupsOf(harness.composition)).toHaveLength(1)
  })

  it('still names a reader the selection excludes but whose agent is installed', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    await harness.invoke('settings:set', { agentSelection: ['codex'] }, TRUSTED_SENDER)
    // The scoped pass is main's follow-up, not part of the reply; let it land so
    // teardown does not close the index while it is still importing.
    await vi.waitFor(() => {
      expect(harness.pushes.at(-1)?.scan?.agents.map((agent) => agent.agentId)).toEqual(['codex'])
    })
    const install = plannedOf(await preview(harness))

    expect(install.plan.otherReaders).toEqual(NEUTRAL_READERS)
  })

  it('names the same readers before install, remove and restore of the neutral path', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    const install = plannedOf(await preview(harness))
    expect(install.plan.otherReaders).toEqual(NEUTRAL_READERS)
    await expect(execute(harness, install.planId)).resolves.toEqual({
      ok: true,
      data: { status: 'committed', pruned: 0 },
    })

    const removeReply = await harness.invoke(
      'writes:previewRemove',
      { agentId: 'codex', sourceId: 'skills-native', resourceName: 'deploy' },
      TRUSTED_SENDER,
    )
    if (!removeReply.ok) throw new Error(`remove preview refused: ${removeReply.error.code}`)
    const remove = plannedOf(removeReply.data)
    expect(remove.plan.otherReaders).toEqual(NEUTRAL_READERS)

    const installBackup = backupsOf(harness.composition).find((backup) => backup.operation === 'install')
    if (installBackup === undefined) throw new Error('the install retained no backup')
    const restoreReply = await harness.invoke('writes:previewRestore', { backupId: installBackup.id }, TRUSTED_SENDER)
    if (!restoreReply.ok) throw new Error(`restore preview refused: ${restoreReply.error.code}`)
    const restore = plannedOf(restoreReply.data)
    expect(restore.plan.otherReaders).toEqual(NEUTRAL_READERS)
  })

  it('removes the Managed Installation, records every other reader and keeps the backup', async () => {
    const home = fixtureHome()
    const { harness, scan } = await installDeploy(home)

    const plan = removePlanFor(home, harness.db, NEUTRAL, 'codex', 'skills-native')
    expect(rowsAt(scan, home.home.resolve(NEUTRAL))).toHaveLength(4)
    expect(plan.targetStatus).toBe('managed')
    expect(plan.otherReaders).toEqual(NEUTRAL_READERS)

    const { outcome, scan: after } = await harness.writes.remove(plan)

    expect(outcome.state).toBe('committed')
    // The journal is where "who else loses the files" survives the write.
    expect(readJournal(harness.db, outcome.journalId)?.readers).toEqual(NEUTRAL_READERS)
    expect(existsSync(home.home.resolve(NEUTRAL))).toBe(false)
    expect(managedCount(harness.db)).toEqual({ count: 0 })

    if (after === null) throw new Error('a committed remove must be followed by a scan')
    // The one directory disappeared for every reader, not only for Codex.
    expect(rowsAt(after, home.home.resolve(NEUTRAL))).toEqual([])
    expect(after.resources.some((resource) => resource.path === `~/${NEUTRAL}`)).toBe(false)

    expect(
      backupsOf(harness.composition)
        .map((backup) => backup.operation)
        .sort(),
    ).toEqual(['install', 'remove'])
  })

  it('removes a Detected Installation without touching a managed record elsewhere', async () => {
    const home = fixtureHome()
    home.write(`${OPENCODE_NATIVE}/SKILL.md`, '---\nname: other\ndescription: Find on disk.\n---\n')
    const { harness } = await installDeploy(home)

    const plan = removePlanFor(home, harness.db, OPENCODE_NATIVE, 'opencode', 'skills-native')
    expect(plan.targetStatus).toBe('detected')

    const { outcome, scan } = await harness.writes.remove(plan)

    expect(outcome.state).toBe('committed')
    expect(existsSync(home.home.resolve(OPENCODE_NATIVE))).toBe(false)
    // A Detected remove still keeps a backup, but the Codex record it never
    // owned stays exactly as it was.
    expect(managedCount(harness.db)).toEqual({ count: 1 })

    if (scan === null) throw new Error('a committed remove must be followed by a scan')
    expect(rowsAt(scan, home.home.resolve(NEUTRAL)).find((row) => row.agentId === 'codex')).toMatchObject({
      status: 'managed',
      managed: { origin: `~/${SOURCE}` },
    })
  })
})
