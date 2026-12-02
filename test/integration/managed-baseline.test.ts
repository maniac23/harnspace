import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { treeHash } from '../../src/main/scan/tree-hash'
import type { AppState } from '../../src/shared/ipc/state'
import { TRUSTED_SENDER, createCompositionFixture, type CompositionFixture } from '../support/composition'

const fixtures: CompositionFixture[] = []

const fixture = (): CompositionFixture => {
  const created = createCompositionFixture('harnspace-baseline-', {
    now: () => new Date('2026-11-21T10:00:00.000Z'),
  })
  fixtures.push(created)
  return created
}

const skill = (name: string, description = 'A test skill.'): string =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`

const writeSkill = (composition: CompositionFixture, directory: string): string =>
  composition.home.write(`.claude/skills/${directory}/SKILL.md`, skill(directory))

const seedRecord = (db: Database, path: string, hash: string): void => {
  db.prepare(
    `INSERT INTO managed_installation
       (agent_id, kind, path, tree_hash, installed_at, origin_kind, origin_path, backup_id)
     VALUES ('claude-code', 'skill', ?, ?, '2026-11-21T09:00:00.000Z', 'local-path', '/src/deploy', 'bkp_seed')`,
  ).run(path, hash)
}

const statusOf = (state: AppState, name: string): string | undefined =>
  state.scan?.installations.find((installation) => installation.kind === 'skill' && installation.name === name)?.status

afterEach(() => {
  for (const composition of fixtures.splice(0)) composition.dispose()
})

describe('statuses against a managed baseline', () => {
  it('reads Managed, Drifted, Broken and Detected from one seeded baseline', async () => {
    const composition = fixture()
    writeSkill(composition, 'managed')
    writeSkill(composition, 'drifted')
    writeSkill(composition, 'broken')
    writeSkill(composition, 'detected')

    const hashes = {
      managed: treeHash(composition.home.home.resolve('.claude/skills/managed')),
      drifted: treeHash(composition.home.home.resolve('.claude/skills/drifted')),
      broken: treeHash(composition.home.home.resolve('.claude/skills/broken')),
    }
    if (hashes.managed === null || hashes.drifted === null || hashes.broken === null) {
      throw new Error('the fixture skills must hash')
    }

    // The record is durable data, so the first launch is what creates the file
    // a second launch can read a baseline from.
    const first = composition.open()
    seedRecord(first.db, '.claude/skills/managed', hashes.managed)
    seedRecord(first.db, '.claude/skills/drifted', hashes.drifted)
    seedRecord(first.db, '.claude/skills/broken', hashes.broken)
    first.db.close()

    composition.home.write('.claude/skills/drifted/SKILL.md', skill('drifted', 'Edited by hand.'))
    composition.home.write('.claude/skills/broken/SKILL.md', '---\nname: broken\ndescription: "unterminated\n---\n')

    const { invoke } = composition.open()
    const boot = await invoke('app:state', undefined, TRUSTED_SENDER)
    if (!boot.ok) throw new Error(`boot state refused: ${boot.error.code}`)

    expect(boot.data.scan).not.toBeNull()
    expect({
      managed: statusOf(boot.data, 'managed'),
      drifted: statusOf(boot.data, 'drifted'),
      broken: statusOf(boot.data, 'broken'),
      detected: statusOf(boot.data, 'detected'),
    }).toEqual({
      managed: 'managed',
      drifted: 'drifted',
      broken: 'broken',
      detected: 'detected',
    })
  })

  it('clears the derived index on reset and preserves managed records, settings and journal', async () => {
    const composition = fixture()
    writeSkill(composition, 'deploy')
    const hash = treeHash(composition.home.home.resolve('.claude/skills/deploy'))
    if (hash === null) throw new Error('the fixture skill must hash')

    const first = composition.open()
    seedRecord(first.db, '.claude/skills/deploy', hash)
    first.db
      .prepare(
        `INSERT INTO journal
           (id, operation, agent_id, source_id, resource_name, target_path, state, created_at, updated_at)
         VALUES ('jrn_seed', 'install', 'claude-code', 'skills-native', 'deploy',
                 '.claude/skills/deploy', 'committed',
                 '2026-11-21T09:00:00.000Z', '2026-11-21T09:00:00.000Z')`,
      )
      .run()
    first.db.close()

    const backup = join(dirname(composition.file), 'backups', 'bkp_seed')
    mkdirSync(backup, { recursive: true })
    writeFileSync(join(backup, 'manifest.json'), '{"formatVersion":1}')

    const push = vi.fn<(state: AppState) => void>()
    const { db, invoke } = composition.open(push)

    const boot = await invoke('app:state', undefined, TRUSTED_SENDER)
    if (!boot.ok) throw new Error(`boot state refused: ${boot.error.code}`)
    expect(statusOf(boot.data, 'deploy')).toBe('managed')

    const themed = await invoke('settings:set', { theme: 'dark' }, TRUSTED_SENDER)
    expect(themed).toEqual({ ok: true, data: null })

    const reset = await invoke('app:resetIndex', undefined, TRUSTED_SENDER)
    expect(reset).toEqual({ ok: true, data: null })

    const pushed = push.mock.calls.at(-1)?.[0]
    if (pushed === undefined) throw new Error('reset did not push a state')

    expect(pushed.revision).toBeGreaterThan(boot.data.revision)
    expect(pushed.settings.theme).toBe('dark')
    expect(statusOf(pushed, 'deploy')).toBe('managed')
    expect(db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()).toEqual({ count: 1 })
    expect(db.prepare('SELECT COUNT(*) AS count FROM journal').get()).toEqual({ count: 1 })
    expect(existsSync(join(backup, 'manifest.json'))).toBe(true)
    // The derived row was cleared and rebuilt from scratch, so its generation
    // starts over rather than continuing the pre-reset sequence.
    expect(db.prepare('SELECT generation FROM last_scan WHERE id = 1').get()).toEqual({ generation: 1 })
  })

  it('degrades every Installation to Detected when the database is deleted, and touches nothing else', async () => {
    const composition = fixture()
    const resource = writeSkill(composition, 'deploy')
    const contents = readFileSync(resource, 'utf8')
    const hash = treeHash(composition.home.home.resolve('.claude/skills/deploy'))
    if (hash === null) throw new Error('the fixture skill must hash')

    const first = composition.open()
    seedRecord(first.db, '.claude/skills/deploy', hash)
    first.db.close()

    const second = composition.open()
    const managed = await second.invoke('app:state', undefined, TRUSTED_SENDER)
    if (!managed.ok) throw new Error(`boot state refused: ${managed.error.code}`)
    expect(statusOf(managed.data, 'deploy')).toBe('managed')
    second.db.close()

    const backup = join(dirname(composition.file), 'backups', 'bkp_seed')
    mkdirSync(backup, { recursive: true })
    writeFileSync(join(backup, 'manifest.json'), '{"formatVersion":1}')

    for (const path of [composition.file, `${composition.file}-wal`, `${composition.file}-shm`]) {
      rmSync(path, { force: true })
    }

    const third = composition.open()
    const fresh = await third.invoke('app:state', undefined, TRUSTED_SENDER)
    if (!fresh.ok) throw new Error(`boot state refused: ${fresh.error.code}`)

    expect(statusOf(fresh.data, 'deploy')).toBe('detected')
    expect(readFileSync(resource, 'utf8')).toBe(contents)
    expect(existsSync(join(backup, 'manifest.json'))).toBe(true)
  })
})
