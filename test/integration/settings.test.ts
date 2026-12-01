import { afterEach, describe, expect, it } from 'vitest'

import { plannedOf } from '../support/bridge-harness'
import { TRUSTED_SENDER, createCompositionFixture, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * Settings through the composition the launch builds: the theme outliving a
 * relaunch, a rescan refused while a write holds the app, and Copy diagnostics
 * crossing the bridge with its text composed in main.
 */

const homes: FixtureHome[] = []
const fixtures: CompositionFixture[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  homes.push(home)
  return home
}

const compositionOver = (
  home: FixtureHome,
  options: Parameters<typeof createCompositionFixture>[1] = {},
): CompositionFixture => {
  const fixture = createCompositionFixture('agent-hub-settings-', { home, ...options })
  fixtures.push(fixture)
  return fixture
}

/** A source skill and a writable OpenCode root, so a preview can plan an install. */
const installableHome = (): FixtureHome => {
  const home = fixtureHome()
  home.write('.origins/deploy/SKILL.md', '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
  home.write('.config/opencode/opencode.json', '{}')
  return home
}

const gate = (): { turn: () => Promise<void>; release: () => void } => {
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  return { turn: () => held, release: () => release() }
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose()
  for (const home of homes.splice(0)) home.dispose()
})

describe('Settings', () => {
  it('keeps the theme across a relaunch', async () => {
    const home = fixtureHome()
    const fixture = compositionOver(home)
    const first = fixture.open()

    await expect(first.invoke('settings:set', { theme: 'dark' }, TRUSTED_SENDER)).resolves.toEqual({
      ok: true,
      data: null,
    })
    first.db.close()

    const second = fixture.open()
    const boot = await second.invoke('app:state', undefined, TRUSTED_SENDER)
    if (!boot.ok) throw new Error(`boot state refused: ${boot.error.code}`)

    expect(boot.data.settings.theme).toBe('dark')
  })

  it('refuses a rescan while a write is running, then accepts one after it settles', async () => {
    const home = installableHome()
    const held = gate()
    const fixture = compositionOver(home, {
      turn: held.turn,
      pickDirectory: async () => home.home.resolve('.origins/deploy'),
    })
    const { invoke } = fixture.open()

    const preview = await invoke('writes:previewInstall', { agentId: 'opencode' }, TRUSTED_SENDER)
    if (!preview.ok) throw new Error(`preview refused: ${preview.error.code}`)
    const plan = plannedOf(preview.data)

    // The write's own follow-up scan is held at a checkpoint, so the write is
    // running when the rescan arrives. A scan and a write never overlap.
    const executing = invoke('writes:execute', { planId: plan.planId }, TRUSTED_SENDER)
    await expect(invoke('scan:start', undefined, TRUSTED_SENDER)).resolves.toEqual({
      ok: false,
      error: { code: 'conflict' },
    })

    held.release()
    await expect(executing).resolves.toMatchObject({ ok: true, data: { status: 'committed' } })

    // Once the write has settled, a rescan is the ordinary thing it was.
    await expect(invoke('scan:start', undefined, TRUSTED_SENDER)).resolves.toEqual({ ok: true, data: null })
  })

  it('composes the diagnostics snapshot in main and puts it on the clipboard', async () => {
    const home = fixtureHome()
    const clipboard: string[] = []
    const fixture = compositionOver(home, {
      writeClipboard: (text) => clipboard.push(text),
      host: {
        electron: '45.3.3',
        chromium: '156.0.8078.80',
        node: '24.22.2',
        macOS: '26.1',
        arch: 'arm64',
        locale: 'en-US',
        isPackaged: true,
      },
      now: () => new Date('2026-11-23T09:00:00.000Z'),
    })
    const { invoke, db } = fixture.open()

    // One failed write and one committed write: only the failure is diagnostic
    // material, and the query is the part the unit test does not drive.
    db.prepare(
      `INSERT INTO journal
         (id, operation, agent_id, source_id, resource_name, target_path, state, created_at, updated_at, failure)
       VALUES ('jrn_failed', 'remove', 'claude-code', 'skills-native', 'deploy', '.claude/skills/deploy',
               'failed', '2026-11-23T08:00:00.000Z', '2026-11-23T08:00:01.000Z',
               '{"step":"verify","code":"internal","message":"the hash did not match"}')`,
    ).run()
    db.prepare(
      `INSERT INTO journal
         (id, operation, agent_id, source_id, resource_name, target_path, state, created_at, updated_at)
       VALUES ('jrn_committed', 'install', 'claude-code', 'skills-native', 'review', '.claude/skills/review',
               'committed', '2026-11-23T08:10:00.000Z', '2026-11-23T08:10:01.000Z')`,
    ).run()

    await expect(invoke('diagnostics:copySnapshot', undefined, TRUSTED_SENDER)).resolves.toEqual({
      ok: true,
      data: null,
    })

    expect(clipboard).toHaveLength(1)
    const text = clipboard[0] ?? ''
    expect(text).toContain('Agent Hub diagnostics')
    expect(text).toContain('App version: 1.2.3')
    expect(text).toContain('Electron: 45.3.3')
    expect(text).toContain('Setup completed: yes')
    expect(text).toContain('Selected agents: Claude Code, Codex, OpenCode, Cursor, Copilot in VS Code')
    expect(text).toContain('jrn_failed remove claude-code step=verify created=2026-11-23T08:00:00.000Z')
    expect(text).not.toContain('jrn_committed')
    expect(text).toContain('"event":"scan-start"')
    expect(text).toContain('Log tail')
  })

  it('copies a snapshot with no literal MCP value from the scan', async () => {
    const home = fixtureHome()
    const secret = 'literal-snapshot-secret'
    home.write(
      '.claude.json',
      JSON.stringify({
        mcpServers: {
          github: {
            command: 'npx',
            args: ['-y', '@modelcontextprotocol/server-github'],
            env: { GITHUB_TOKEN: secret },
          },
        },
      }),
    )
    const clipboard: string[] = []
    const fixture = compositionOver(home, { writeClipboard: (text) => clipboard.push(text) })
    const { invoke } = fixture.open()

    await expect(invoke('diagnostics:copySnapshot', undefined, TRUSTED_SENDER)).resolves.toEqual({
      ok: true,
      data: null,
    })

    expect(clipboard).toHaveLength(1)
    expect(clipboard[0]).toContain('Agent Hub diagnostics')
    expect(clipboard[0]).not.toContain(secret)
  })

  it('resolves internal when the clipboard rejects, and writes nothing else', async () => {
    const home = fixtureHome()
    const fixture = compositionOver(home, {
      writeClipboard: () => {
        throw new Error('clipboard unavailable')
      },
    })
    const { invoke } = fixture.open()

    await expect(invoke('diagnostics:copySnapshot', undefined, TRUSTED_SENDER)).resolves.toEqual({
      ok: false,
      error: { code: 'internal' },
    })
  })
})
