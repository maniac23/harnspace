import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { treeHash } from '../../src/main/scan/tree-hash'
import { listBackups, readBackupManifest } from '../../src/main/write/backup'
import type { AppState } from '../../src/shared/ipc/state'
import type { PreviewOutcome } from '../../src/shared/write'
import { createCompositionFixture, TRUSTED_SENDER, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `writes:previewRemove`: the plan a remove sheet shows, from the Installation
 * the row names to the backup the removal leaves behind. The renderer sends an
 * identity (agent, source, name), never a path, and main resolves the tree it
 * would delete from the last scan.
 *
 * Every path is inside a fixture home; the writable agent under test is
 * OpenCode, whose native skill source is one install target.
 */

const SOURCE = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'
const NEUTRAL = '.agents/skills/deploy'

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
  readonly db: Database
  readonly invoke: ReturnType<CompositionFixture['open']>['invoke']
  readonly pushes: AppState[]
}

const harnessFor = (home: FixtureHome): Harness => {
  const pushes: AppState[] = []
  const composition = createCompositionFixture('harnspace-write-preview-remove-', {
    home,
    pickDirectory: async () => home.home.resolve(SOURCE),
    now: () => new Date('2026-11-23T12:00:00.000Z'),
  })
  compositions.push(composition)
  const { db, invoke } = composition.open((state) => pushes.push(state))
  return { composition, db, invoke, pushes }
}

const previewInstall = async (harness: Harness): Promise<PreviewOutcome> => {
  const reply = await harness.invoke('writes:previewInstall', { agentId: 'opencode' }, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`install preview refused: ${reply.error.code}`)
  return reply.data
}

const plannedOf = (outcome: PreviewOutcome) => {
  if (outcome.kind !== 'planned') throw new Error('the preview was expected to hold a plan')
  return outcome
}

const execute = async (harness: Harness, planId: string) => harness.invoke('writes:execute', { planId }, TRUSTED_SENDER)

const previewRemoveReply = (harness: Harness, input: Record<string, unknown>) =>
  harness.invoke('writes:previewRemove', input, TRUSTED_SENDER)

const previewRemove = async (harness: Harness, input: Record<string, unknown>): Promise<PreviewOutcome> => {
  const reply = await previewRemoveReply(harness, input)
  if (!reply.ok) throw new Error(`remove preview refused: ${reply.error.code}`)
  return reply.data
}

const backupsOf = (composition: CompositionFixture) => {
  const root = join(dirname(composition.file), 'backups')
  return { root, backups: listBackups(root) }
}

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('the remove preview', () => {
  it('names every path and the managed origin of an Installation Harnspace installed', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    const install = plannedOf(await previewInstall(harness))
    await execute(harness, install.planId)

    const outcome = plannedOf(
      await previewRemove(harness, {
        agentId: 'opencode',
        sourceId: 'skills-native',
        resourceName: 'deploy',
      }),
    )

    expect(outcome.planId).toMatch(/^plan_/)
    expect(outcome.plan).toMatchObject({
      kind: 'remove',
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: home.home.resolve(TARGET),
      targetStatus: 'managed',
      fileCount: 2,
      otherReaders: [],
      conflicts: [],
      origin: { kind: 'local-path', path: '~/.origins/deploy' },
    })
    expect(outcome.plan.entries.map((entry) => [entry.path, entry.action])).toEqual([
      ['', 'delete'],
      ['SKILL.md', 'delete'],
      ['reference.md', 'delete'],
    ])
    expect(outcome.plan.expectedTargetHash).toBeTypeOf('string')
  })

  it('leaves the created-by fact empty for an Installation Harnspace did not make', async () => {
    const home = fixtureHome()
    home.write(`${NEUTRAL}/SKILL.md`, '---\nname: deploy\ndescription: Not ours.\n---\n')
    const harness = harnessFor(home)

    const outcome = plannedOf(
      await previewRemove(harness, {
        agentId: 'opencode',
        sourceId: 'skills-compat-agents',
        resourceName: 'deploy',
      }),
    )

    expect(outcome.plan).toMatchObject({
      kind: 'remove',
      targetPath: home.home.resolve(NEUTRAL),
      targetStatus: 'detected',
      fileCount: 1,
    })
    expect(outcome.plan.origin).toBeUndefined()
  })

  it('names Harnspace as the creator when another reader holds the record for a shared path', async () => {
    const home = fixtureHome()
    home.write(`${NEUTRAL}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n')
    const harness = harnessFor(home)

    const hash = treeHash(home.home.resolve(NEUTRAL))
    if (hash === null) throw new Error('the fixture neutral directory must hash')
    harness.db
      .prepare(
        `
        INSERT INTO managed_installation
          (agent_id, kind, path, tree_hash, installed_at, origin_kind, origin_path, backup_id)
        VALUES (?, 'skill', ?, ?, '2026-11-21T09:00:00.000Z', 'local-path', '~/.origins/deploy', NULL)
      `,
      )
      .run('codex', NEUTRAL, hash)

    const outcome = plannedOf(
      await previewRemove(harness, {
        agentId: 'opencode',
        sourceId: 'skills-compat-agents',
        resourceName: 'deploy',
      }),
    )

    // The removal names OpenCode's compat row, whose pair has no record; the
    // path is still Harnspace's, so the sheet must not credit another tool.
    expect(outcome.plan.targetStatus).toBe('detected')
    expect(outcome.plan.origin).toEqual({ kind: 'local-path', path: '~/.origins/deploy' })

    await execute(harness, outcome.planId)

    // The backup must carry the same identity, or restoring the files would
    // leave the Installation Detected (`backup-format.md`).
    const { root, backups } = backupsOf(harness.composition)
    const removal = backups.find((backup) => backup.operation === 'remove')
    if (removal === undefined) throw new Error('the remove retained no backup')
    expect(readBackupManifest(root, removal.id)?.previousRecord).toMatchObject({
      origin: { kind: 'local-path', path: '~/.origins/deploy' },
      treeHash: hash,
    })
  })

  it('names every other agent that reads a shared path, and records them in the journal', async () => {
    const home = fixtureHome()
    home.write(`${NEUTRAL}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n')
    home.write('.codex/.keep', '')
    home.write('.cursor/.keep', '')
    home.write('.copilot/.keep', '')
    const harness = harnessFor(home)

    const outcome = plannedOf(
      await previewRemove(harness, {
        agentId: 'opencode',
        sourceId: 'skills-compat-agents',
        resourceName: 'deploy',
      }),
    )

    expect(outcome.plan.otherReaders).toEqual([
      { agentId: 'codex', sourceId: 'skills-native', availability: 'available' },
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-agents', availability: 'available' },
      { agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'available' },
    ])
  })

  it('removes the tree, pushes a scan without it, and leaves the backup Settings will list', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    const install = plannedOf(await previewInstall(harness))
    await execute(harness, install.planId)

    const remove = plannedOf(
      await previewRemove(harness, {
        agentId: 'opencode',
        sourceId: 'skills-native',
        resourceName: 'deploy',
      }),
    )

    await expect(execute(harness, remove.planId)).resolves.toEqual({
      ok: true,
      data: { status: 'committed', pruned: 0 },
    })

    expect(existsSync(home.home.resolve(TARGET))).toBe(false)
    expect(
      harness.pushes
        .at(-1)
        ?.scan?.installations.some((installation) => installation.resolvedPath === home.home.resolve(TARGET)),
    ).toBe(false)

    const { root, backups } = backupsOf(harness.composition)
    const removal = backups.find((backup) => backup.operation === 'remove')
    expect(removal).toMatchObject({
      operation: 'remove',
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: TARGET,
      targetExisted: true,
      fileCount: 2,
    })
    if (removal === undefined) throw new Error('the remove retained no backup')
    expect(readBackupManifest(root, removal.id)).not.toBeNull()
    expect(readFileSync(home.home.resolve(`${SOURCE}/SKILL.md`), 'utf8')).toContain('name: deploy')
  })

  it('consumes its plan once, so a replay is plan-stale', async () => {
    const home = fixtureHome()
    home.write(`${NEUTRAL}/SKILL.md`, '---\nname: deploy\ndescription: Not ours.\n---\n')
    const harness = harnessFor(home)
    const { planId } = plannedOf(
      await previewRemove(harness, {
        agentId: 'opencode',
        sourceId: 'skills-compat-agents',
        resourceName: 'deploy',
      }),
    )

    await expect(execute(harness, planId)).resolves.toEqual({ ok: true, data: { status: 'committed', pruned: 0 } })
    await expect(execute(harness, planId)).resolves.toEqual({ ok: false, error: { code: 'plan-stale' } })
  })

  it('refuses a read-only agent and an identity the last scan does not hold', async () => {
    const home = fixtureHome()
    home.write('.cursor/skills/deploy/SKILL.md', '---\nname: deploy\ndescription: Read only.\n---\n')
    const harness = harnessFor(home)

    await expect(
      previewRemoveReply(harness, {
        agentId: 'cursor',
        sourceId: 'skills-native',
        resourceName: 'deploy',
      }),
    ).resolves.toEqual({ ok: false, error: { code: 'not-permitted' } })

    await expect(
      previewRemoveReply(harness, {
        agentId: 'opencode',
        sourceId: 'skills-native',
        resourceName: 'gone',
      }),
    ).resolves.toEqual({ ok: false, error: { code: 'not-found' } })
  })

  it('refuses a request carrying a path, because the renderer names identities only', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    await expect(
      previewRemoveReply(harness, {
        agentId: 'opencode',
        sourceId: 'skills-native',
        resourceName: 'deploy',
        path: home.home.resolve(TARGET),
      }),
    ).resolves.toEqual({ ok: false, error: { code: 'invalid-request' } })
  })

  it('gives a target the scan listed but disk no longer holds a blocked plan with no execute step', async () => {
    const home = fixtureHome()
    home.write(`${NEUTRAL}/SKILL.md`, '---\nname: deploy\ndescription: Not ours.\n---\n')
    const harness = harnessFor(home)

    rmSync(home.home.resolve(NEUTRAL), { recursive: true })
    const outcome = plannedOf(
      await previewRemove(harness, {
        agentId: 'opencode',
        sourceId: 'skills-compat-agents',
        resourceName: 'deploy',
      }),
    )

    expect(outcome.plan.conflicts.map((conflict) => conflict.code)).toEqual(['target-absent'])
    await expect(execute(harness, outcome.planId)).resolves.toEqual({
      ok: false,
      error: { code: 'not-permitted' },
    })
  })
})
