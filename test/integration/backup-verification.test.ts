import { lstatSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { captureBackup, verifyBackup } from '../../src/main/write/backup'
import type { WritePlan } from '../../src/main/write/plan'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `backup-format.md`'s three levels of verification, one defeat per level. A
 * restore calls this before it reads the target, so each failure here is what
 * "aborts with the target untouched" rests on.
 */

const TARGET = '.config/opencode/skills/deploy'
const START = Date.parse('2026-11-22T12:00:00.000Z')

const fixtures: FixtureHome[] = []
const roots: string[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  fixtures.push(home)
  return home
}

const backupsRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'harnspace-verify-'))
  roots.push(root)
  return root
}

const planFor = (home: FixtureHome): WritePlan => ({
  kind: 'remove',
  agentId: 'opencode',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: home.home.resolve(TARGET),
  targetStatus: 'detected',
  entries: [],
  fileCount: 0,
  totalBytes: 0,
  otherReaders: [],
  conflicts: [],
  warnings: [],
})

const captured = () => {
  const home = fixtureHome()
  home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n')
  home.write(`${TARGET}/reference.md`, '# Reference\n')
  const root = backupsRoot()
  const manifest = captureBackup({
    backupsRoot: root,
    home: home.home,
    plan: planFor(home),
    now: () => new Date(START),
  })

  return { home, root, manifest, files: join(root, manifest.id, 'files') }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  for (const home of fixtures.splice(0)) home.dispose()
})

describe('verifying a backup at three levels', () => {
  it('accepts a backup it has just written', () => {
    const { root, manifest } = captured()

    const verification = verifyBackup(root, manifest.id)

    expect(verification).toMatchObject({ isUsable: true, manifest: { id: manifest.id } })
  })

  it('refuses a backup with no manifest', () => {
    const { root, manifest } = captured()
    unlinkSync(join(root, manifest.id, 'manifest.json'))

    expect(verifyBackup(root, manifest.id)).toMatchObject({ isUsable: false, problem: 'manifest-absent' })
  })

  it('refuses a manifest that is not readable data', () => {
    const { root, manifest } = captured()
    writeFileSync(join(root, manifest.id, 'manifest.json'), 'not json')

    expect(verifyBackup(root, manifest.id)).toMatchObject({ isUsable: false, problem: 'manifest-unreadable' })
  })

  it('refuses an entry that is missing from the mirror', () => {
    const { root, manifest, files } = captured()
    unlinkSync(join(files, 'reference.md'))

    expect(verifyBackup(root, manifest.id)).toMatchObject({ isUsable: false, problem: 'entry-absent' })
  })

  it('refuses an entry whose size no longer matches the manifest', () => {
    const { root, manifest, files } = captured()
    writeFileSync(join(files, 'reference.md'), '# Reference, extended\n')

    expect(verifyBackup(root, manifest.id)).toMatchObject({ isUsable: false, problem: 'entry-mismatch' })
  })

  it('refuses a file whose bytes changed without changing its size', () => {
    const { root, manifest, files } = captured()
    const path = join(files, 'reference.md')
    writeFileSync(path, readFileSync(path, 'utf8').replace('Reference', 'Reference'.replace('R', 'X')))

    expect(verifyBackup(root, manifest.id)).toMatchObject({ isUsable: false, problem: 'hash-mismatch' })
  })

  it('reads a manifest written before phase was recorded as a pre-write copy', () => {
    const { root, manifest } = captured()
    const path = join(root, manifest.id, 'manifest.json')
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
    delete parsed.phase
    writeFileSync(path, JSON.stringify(parsed))

    expect(verifyBackup(root, manifest.id)).toMatchObject({
      isUsable: true,
      manifest: { id: manifest.id, phase: 'before' },
    })
  })

  it('captures a flat skill as a file, so it never reads as an empty tree', () => {
    const home = fixtureHome()
    const content = '---\nname: changelog\ndescription: Keep a changelog.\n---\n'
    const targetPath = home.write('.config/opencode/skills/changelog.md', content)
    const root = backupsRoot()

    const manifest = captureBackup({
      backupsRoot: root,
      home: home.home,
      plan: { ...planFor(home), resourceName: 'changelog', targetPath },
      now: () => new Date(START),
    })

    expect(manifest).toMatchObject({ layout: 'file', fileCount: 1, totalBytes: Buffer.byteLength(content) })
    expect(manifest.entries).toEqual([
      {
        path: '',
        type: 'file',
        mode: expect.any(Number),
        size: Buffer.byteLength(content),
        hash: expect.stringMatching(/^sha256:/),
      },
    ])

    const files = join(root, manifest.id, 'files')
    expect(lstatSync(files).isFile()).toBe(true)
    expect(readFileSync(files, 'utf8')).toBe(content)
    expect(verifyBackup(root, manifest.id)).toMatchObject({
      isUsable: true,
      manifest: { layout: 'file', entries: manifest.entries },
    })
  })

  it('reads a version-1 tree backup whose manifest has no layout marker', () => {
    const { root, manifest } = captured()
    const path = join(root, manifest.id, 'manifest.json')
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
    delete parsed.layout
    parsed.formatVersion = 1
    writeFileSync(path, JSON.stringify(parsed))

    expect(verifyBackup(root, manifest.id)).toMatchObject({
      isUsable: true,
      manifest: { id: manifest.id, formatVersion: 1, layout: 'tree' },
    })
  })

  it('refuses a version-2 manifest that does not say which shape it wrote', () => {
    const { root, manifest } = captured()
    const path = join(root, manifest.id, 'manifest.json')
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
    delete parsed.layout
    writeFileSync(path, JSON.stringify(parsed))

    expect(verifyBackup(root, manifest.id)).toMatchObject({
      isUsable: false,
      problem: 'manifest-unreadable',
    })
  })

  it('refuses a file layout whose root entry is not exactly one file', () => {
    const { root, manifest } = captured()
    const path = join(root, manifest.id, 'manifest.json')
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
    writeFileSync(path, JSON.stringify({ ...parsed, layout: 'file' }))

    expect(verifyBackup(root, manifest.id)).toMatchObject({
      isUsable: false,
      problem: 'manifest-unreadable',
    })
  })

  it('refuses a tree layout whose root entry is a file', () => {
    const home = fixtureHome()
    const targetPath = home.write('.config/opencode/skills/changelog.md', '# changelog\n')
    const root = backupsRoot()
    const manifest = captureBackup({
      backupsRoot: root,
      home: home.home,
      plan: { ...planFor(home), resourceName: 'changelog', targetPath },
      now: () => new Date(START),
    })
    const path = join(root, manifest.id, 'manifest.json')
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
    writeFileSync(path, JSON.stringify({ ...parsed, layout: 'tree' }))

    expect(verifyBackup(root, manifest.id)).toMatchObject({
      isUsable: false,
      problem: 'manifest-unreadable',
    })
  })

  it('refuses an after-phase backup with no record to restore', () => {
    const { root, manifest } = captured()
    const path = join(root, manifest.id, 'manifest.json')
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
    writeFileSync(path, JSON.stringify({ ...parsed, operation: 'install', phase: 'after' }))

    expect(verifyBackup(root, manifest.id)).toMatchObject({
      isUsable: false,
      problem: 'manifest-unreadable',
    })
  })
})
