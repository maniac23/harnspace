import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { listBackups } from '../../src/main/write/backup'
import type { AppState } from '../../src/shared/ipc/state'
import type { PreviewOutcome } from '../../src/shared/write'
import { createCompositionFixture, TRUSTED_SENDER, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `write-path.md`'s source validation through the bridge: a picked folder and
 * an Installation offered for copy are both checked against the **target**
 * agent's manifest rules before a plan exists. A blocked preview has no execute
 * step, and executing anyway is refused before backup, journal or stage.
 *
 * Every path is inside a fixture home.
 */

const EMPTY = '.origins/empty'
const CLAUDE_SOURCE = '.claude/skills/deploy'
const OPENCODE_TARGET = '.config/opencode/skills/deploy'
const CODEX_TARGET = '.agents/skills/deploy'

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  fixtures.push(home)
  return home
}

interface Harness {
  readonly composition: CompositionFixture
  readonly invoke: ReturnType<CompositionFixture['open']>['invoke']
  readonly pushes: AppState[]
  readonly db: ReturnType<CompositionFixture['open']>['db']
}

const harnessFor = (home: FixtureHome, picked: string): Harness => {
  const pushes: AppState[] = []
  const composition = createCompositionFixture('agent-hub-write-invalid-', {
    home,
    pickDirectory: async () => home.home.resolve(picked),
  })
  compositions.push(composition)
  const { invoke, db } = composition.open((state) => pushes.push(state))
  return { composition, invoke, pushes, db }
}

const preview = async (harness: Harness, input: Record<string, unknown>): Promise<PreviewOutcome> => {
  const reply = await harness.invoke('writes:previewInstall', input, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`preview refused: ${reply.error.code}`)
  return reply.data
}

const plannedOf = (outcome: PreviewOutcome) => {
  if (outcome.kind !== 'planned') throw new Error('the preview was expected to hold a plan')
  return outcome
}

const backupsOf = (harness: Harness) => listBackups(join(dirname(harness.composition.file), 'backups'))

const countOf = (harness: Harness, table: 'journal' | 'managed_installation'): number =>
  (harness.db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('a blocked install leaves nothing behind', () => {
  it('refuses an empty picked folder before backup or journal', async () => {
    const home = fixtureHome()
    home.write('.config/opencode/opencode.json', '{}')
    home.write(`${EMPTY}/README.md`, '# nothing to install\n')
    const harness = harnessFor(home, EMPTY)

    const outcome = plannedOf(await preview(harness, { agentId: 'opencode' }))

    expect(outcome.plan.conflicts).toEqual([
      {
        code: 'source-invalid',
        message: 'OpenCode needs a readable SKILL.md in the folder.',
      },
    ])
    expect(outcome.plan.fileCount).toBe(0)
    expect(outcome.plan.expectedSourceHash).toBeUndefined()

    await expect(harness.invoke('writes:execute', { planId: outcome.planId }, TRUSTED_SENDER)).resolves.toEqual({
      ok: false,
      error: { code: 'not-permitted' },
    })

    expect(existsSync(home.home.resolve(OPENCODE_TARGET))).toBe(false)
    expect(existsSync(home.home.resolve('.config/opencode/skills'))).toBe(false)
    expect(backupsOf(harness)).toEqual([])
    expect(countOf(harness, 'journal')).toBe(0)
    expect(countOf(harness, 'managed_installation')).toBe(0)
  })

  it('asks Codex’s rules when copying a Claude Installation with no description', async () => {
    const home = fixtureHome()
    // Claude Code requires neither field, so this is a valid Claude skill.
    home.write(`${CLAUDE_SOURCE}/SKILL.md`, '---\nname: deploy\n---\n\n# deploy\n')
    home.write('.codex/.keep', '')
    const harness = harnessFor(home, CLAUDE_SOURCE)

    const outcome = plannedOf(
      await preview(harness, {
        agentId: 'codex',
        from: { agentId: 'claude-code', sourceId: 'skills-native', resourceName: 'deploy' },
      }),
    )

    expect(outcome.plan).toMatchObject({
      agentId: 'codex',
      sourcePath: home.home.resolve(CLAUDE_SOURCE),
      targetPath: home.home.resolve(CODEX_TARGET),
      fileCount: 0,
    })
    expect(outcome.plan.conflicts).toEqual([
      {
        code: 'source-invalid',
        message: 'Codex requires a description in SKILL.md frontmatter.',
      },
    ])

    await expect(harness.invoke('writes:execute', { planId: outcome.planId }, TRUSTED_SENDER)).resolves.toEqual({
      ok: false,
      error: { code: 'not-permitted' },
    })

    expect(existsSync(home.home.resolve(CODEX_TARGET))).toBe(false)
    expect(existsSync(home.home.resolve('.agents/skills'))).toBe(false)
    expect(backupsOf(harness)).toEqual([])
    expect(countOf(harness, 'journal')).toBe(0)
    expect(countOf(harness, 'managed_installation')).toBe(0)
  })
})
