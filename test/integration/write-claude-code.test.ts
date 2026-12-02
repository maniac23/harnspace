import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { adapters as registry } from '../../src/main/adapters/registry'
import { listBackups } from '../../src/main/write/backup'
import { readJournal } from '../../src/main/write/journal'
import { planRemove, type WritePlan } from '../../src/main/write/plan'
import { readersOf } from '../../src/main/write/readers'
import type { WriteService } from '../../src/main/write/service'
import type { AppState } from '../../src/shared/ipc/state'
import type { Installation, ScanResult } from '../../src/shared/scan'
import type { PreviewOutcome } from '../../src/shared/write'
import { createCompositionFixture, TRUSTED_SENDER, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * Claude Code is the second writable agent (#38). Its skill format is a
 * directory holding `SKILL.md`, which is what the shared write path already
 * copies, so nothing agent-specific happens in the write: the preview is the
 * same one OpenCode uses, and the adapter's Claude Code codec reads the result
 * back in the follow-up scan. A folder other agents read is the ordinary case —
 * `~/.claude/skills` is also OpenCode's, Cursor's and Copilot's compatibility
 * source. The app-side reader is not the agent itself; Claude Code loading the
 * directory with its own command is the real-install check recorded on #38.
 *
 * Every path is inside a fixture home; nothing here can reach a real `.claude`.
 */

const SOURCE = '.origins/deploy'
const TARGET = '.claude/skills/deploy'

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

interface FixtureOptions {
  /** False writes a home with no `~/.claude`, the absent-target case. */
  readonly hasClaudeRoot?: boolean
  /** True makes the compatibility readers available, so the scan lists them too. */
  readonly hasCompatReaders?: boolean
}

const fixtureHome = (options: FixtureOptions = {}): FixtureHome => {
  const home = createFixtureHome()

  // Claude Code's own format: a directory with SKILL.md. The fields beyond
  // name and description are the ones only Claude Code documents.
  home.write(
    `${SOURCE}/SKILL.md`,
    '---\nname: deploy\ndescription: Ship a release.\nallowed-tools: Bash\n---\n\n# deploy\n',
  )
  home.write(`${SOURCE}/reference.md`, '# Reference\n')

  if (options.hasClaudeRoot !== false) home.write('.claude/settings.json', '{}')
  if (options.hasCompatReaders === true) {
    home.write('.config/opencode/opencode.json', '{}')
    home.write('.cursor/.keep', '')
    home.write('.copilot/.keep', '')
  }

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
  const composition = createCompositionFixture('harnspace-write-claude-code-', {
    home,
    pickDirectory: async () => home.home.resolve(SOURCE),
  })
  compositions.push(composition)

  const { db, invoke, writes } = composition.open((state) => pushes.push(state))
  return { composition, db, invoke, writes, pushes }
}

const preview = async (harness: Harness): Promise<PreviewOutcome> => {
  const reply = await harness.invoke('writes:previewInstall', { agentId: 'claude-code' }, TRUSTED_SENDER)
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

const rowsAt = (scan: ScanResult, path: string): Installation[] =>
  scan.installations.filter((installation) => installation.resolvedPath === path)

const installDeploy = async (home: FixtureHome): Promise<{ harness: Harness; scan: ScanResult }> => {
  const harness = harnessFor(home)
  const { planId } = plannedOf(await preview(harness))

  await expect(execute(harness, planId)).resolves.toEqual({ ok: true, data: { status: 'committed', pruned: 0 } })

  return { harness, scan: scanOf(harness) }
}

const removePlanFor = (home: FixtureHome, scan: ScanResult | null): WritePlan => {
  const targetPath = home.home.resolve(TARGET)
  const row = scan?.installations.find(
    (installation) => installation.agentId === 'claude-code' && installation.resolvedPath === targetPath,
  )

  return planRemove({
    home: home.home,
    agentId: 'claude-code',
    sourceId: 'skills-native',
    resourceName: 'deploy',
    targetPath,
    targetStatus: row?.status ?? 'detected',
    otherReaders: readersOf({
      adapters: registry.map((adapter) => adapter.descriptor),
      home: home.home,
      agentId: 'claude-code',
      sourceId: 'skills-native',
      targetPath,
    }),
  })
}

const backupsOf = (composition: CompositionFixture) => listBackups(join(dirname(composition.file), 'backups'))

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const home of fixtures.splice(0)) home.dispose()
})

describe('Claude Code as a second writer', () => {
  it('plans the install into its own skills folder and names the three compatibility readers', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    const outcome = plannedOf(await preview(harness))

    expect(outcome.plan).toMatchObject({
      kind: 'install',
      agentId: 'claude-code',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: home.home.resolve(TARGET),
      targetStatus: 'absent',
      fileCount: 2,
      conflicts: [],
    })
    expect(outcome.plan.otherReaders).toEqual([
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-claude', availability: 'potential' },
      { agentId: 'cursor', sourceId: 'skills-compat-claude', availability: 'potential' },
      { agentId: 'opencode', sourceId: 'skills-compat-claude', availability: 'potential' },
    ])
    // `~/.claude/skills` itself does not exist yet; the install creates it.
    expect(outcome.plan.warnings.map((warning) => warning.code)).toEqual(['source-parent-absent'])
    expect(existsSync(home.home.resolve(TARGET))).toBe(false)
  })

  it('installs, and the adapter’s Claude Code reader resolves the result as Managed', async () => {
    const home = fixtureHome({ hasCompatReaders: true })
    const { harness, scan } = await installDeploy(home)

    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toContain('name: deploy')
    expect(existsSync(home.home.resolve(`${TARGET}/reference.md`))).toBe(true)

    const targetPath = home.home.resolve(TARGET)

    // The adapter's Claude Code codec parsed the installed tree: a read that
    // produced a problem would make its Installation Broken, so Managed is the
    // proof. The scan shares one ParsedResource per path, so the row is what
    // names the agent whose rules accepted it.
    const resource = scan.resources.find(
      (candidate) => candidate.path === '~/.claude/skills/deploy' && candidate.kind === 'skill',
    )
    expect(resource).toMatchObject({
      name: 'deploy',
      description: 'Ship a release.',
      frontmatter: { name: 'deploy', description: 'Ship a release.', 'allowed-tools': 'Bash' },
    })
    expect(resource?.files?.map((file) => file.path)).toEqual([
      '~/.claude/skills/deploy/SKILL.md',
      '~/.claude/skills/deploy/reference.md',
    ])
    expect(scan.problems.filter((problem) => problem.path.startsWith('~/.claude/skills/deploy'))).toEqual([])

    const rows = rowsAt(scan, targetPath)
    expect(rows.map((row) => `${row.agentId}/${row.sourceId}/${row.role}/${row.status}`).sort()).toEqual([
      'claude-code/skills-native/native/managed',
      'copilot-vscode/skills-compat-claude/compat/detected',
      'cursor/skills-compat-claude/compat/detected',
      'opencode/skills-compat-claude/compat/detected',
    ])

    expect(rows.find((row) => row.agentId === 'claude-code')?.managed).toMatchObject({
      origin: '~/.origins/deploy',
    })
    expect(backupsOf(harness.composition)).toHaveLength(1)
  })

  it('removes the Managed Installation, keeps its backup and records every reader', async () => {
    const home = fixtureHome({ hasCompatReaders: true })
    const { harness, scan } = await installDeploy(home)

    const plan = removePlanFor(home, scan)
    expect(plan.conflicts).toEqual([])
    expect(plan.otherReaders).toEqual([
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-claude', availability: 'available' },
      { agentId: 'cursor', sourceId: 'skills-compat-claude', availability: 'available' },
      { agentId: 'opencode', sourceId: 'skills-compat-claude', availability: 'available' },
    ])

    const { outcome, scan: after } = await harness.writes.remove(plan)

    expect(outcome.state).toBe('committed')
    expect(readJournal(harness.db, outcome.journalId)?.readers).toEqual(plan.otherReaders)
    expect(existsSync(home.home.resolve(TARGET))).toBe(false)
    expect(harness.db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()).toEqual({ count: 0 })
    if (after === null) throw new Error('a committed remove must be followed by a scan')

    // Claude Code's reader no longer sees the skill, and neither do its readers.
    expect(rowsAt(after, home.home.resolve(TARGET))).toEqual([])
    expect(after.resources.some((candidate) => candidate.path === '~/.claude/skills/deploy')).toBe(false)

    const backups = backupsOf(harness.composition)
    expect(backups.map((backup) => backup.operation).sort()).toEqual(['install', 'remove'])
  })

  it('blocks an install when the target agent’s own folder is absent, creating nothing', async () => {
    const home = fixtureHome({ hasClaudeRoot: false })
    const harness = harnessFor(home)

    const outcome = plannedOf(await preview(harness))

    expect(outcome.plan.conflicts.map((conflict) => conflict.code)).toEqual(['agent-unavailable'])
    expect(outcome.plan.fileCount).toBe(0)
    await expect(execute(harness, outcome.planId)).resolves.toEqual({ ok: false, error: { code: 'not-permitted' } })
    expect(existsSync(home.home.resolve('.claude'))).toBe(false)
  })

  it('reports a missing remove target as a conflict, touching nothing', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    const plan = removePlanFor(home, null)

    expect(plan.conflicts.map((conflict) => conflict.code)).toEqual(['target-absent'])
    await expect(harness.writes.remove(plan)).rejects.toMatchObject({ code: 'not-permitted' })
    expect(existsSync(home.home.resolve(TARGET))).toBe(false)
    expect(backupsOf(harness.composition)).toEqual([])
  })

  it('removes through the headless harness, which resolves Claude Code’s native source itself', () => {
    const home = fixtureHome({ hasCompatReaders: true })
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
    home.write(`${TARGET}/reference.md`, '# Reference\n')
    const dataDir = join(home.root, 'harness-data')

    const child = spawnSync(
      join(process.cwd(), 'node_modules', '.bin', 'tsx'),
      [
        join(process.cwd(), 'scripts', 'write-remove.ts'),
        '--agent',
        'claude-code',
        '--name',
        'deploy',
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
      targetStatus: string
      readers: { agentId: string; sourceId: string }[]
      installation: unknown
    }

    expect(output.status).toBe('committed')
    expect(output.target).toBe(`~/${TARGET}`)
    expect(output.targetStatus).toBe('detected')
    expect(output.readers).toEqual([
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-claude', availability: 'available' },
      { agentId: 'cursor', sourceId: 'skills-compat-claude', availability: 'available' },
      { agentId: 'opencode', sourceId: 'skills-compat-claude', availability: 'available' },
    ])
    expect(output.installation).toBeNull()
    expect(existsSync(home.home.resolve(TARGET))).toBe(false)
  })
})
