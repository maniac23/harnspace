import { describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import type { AgentObservation, Installation, ParsedResource, Problem, ScanResult } from '../../src/shared/scan'
import { derivePluginsSurface } from '../../src/renderer/src/derive/plugins'

/**
 * `scope.md`'s Plugins section: a read-only inventory grouped by agent, with
 * manifest name, version, description and Reveal. OpenCode's modules have no
 * manifest, so its detail stops at name and location; an unreadable source
 * degrades only the group it belongs to.
 */

const adapters: readonly AdapterDescriptor[] = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor]

const observation = (overrides: Partial<AgentObservation> = {}): AgentObservation => ({
  agentId: 'claude-code',
  available: true,
  kinds: { skill: 'empty', plugin: 'ok', mcp: 'empty' },
  counts: { skill: 0, plugin: 1, mcp: 0 },
  ...overrides,
})

const pluginInstallation = (overrides: Partial<Installation> = {}): Installation => ({
  agentId: 'claude-code',
  sourceId: 'plugins-root',
  role: 'native',
  kind: 'plugin',
  name: 'build-tools',
  resourcePath: '~/.claude/plugins/build-tools',
  resolvedPath: '/fixture/.claude/plugins/build-tools',
  status: 'detected',
  ...overrides,
})

const pluginResource = (overrides: Partial<ParsedResource> = {}): ParsedResource => ({
  agentId: 'claude-code',
  kind: 'plugin',
  sourceId: 'plugins-root',
  id: 'build-tools',
  name: 'build-tools',
  path: '~/.claude/plugins/build-tools',
  manifest: { name: 'build-tools', version: '1.2.0', description: 'Lint and bundle a release.' },
  ...overrides,
})

const scanOf = (options: {
  agents?: AgentObservation[]
  installations?: Installation[]
  resources?: ParsedResource[]
  problems?: Problem[]
}): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-21T10:00:00.000Z',
  completedAt: '2026-11-21T10:00:01.000Z',
  agents: options.agents ?? [observation()],
  resources: options.resources ?? [pluginResource()],
  installations: options.installations ?? [pluginInstallation()],
  problems: options.problems ?? [],
  counters: {
    filesRead: 1,
    sourcesRead: 1,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: options.installations?.length ?? 1,
    shadowed: 0,
  },
})

describe('the Plugins surface', () => {
  it('is the no-scan state until the first import lands', () => {
    expect(derivePluginsSurface(null, adapters)).toEqual({ kind: 'no-scan' })
  })

  it('groups plugins by agent in registry order, with the manifest facts and location', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [
          observation(),
          observation({
            agentId: 'codex',
            counts: { skill: 0, plugin: 1, mcp: 0 },
          }),
        ],
        installations: [
          pluginInstallation(),
          pluginInstallation({
            agentId: 'codex',
            name: 'review-pack',
            resourcePath: '~/.codex/plugins/cache/market/review-pack/2.1.0',
            resolvedPath: '/fixture/.codex/plugins/cache/market/review-pack/2.1.0',
          }),
        ],
        resources: [
          pluginResource(),
          pluginResource({
            agentId: 'codex',
            name: 'review-pack',
            path: '~/.codex/plugins/cache/market/review-pack/2.1.0',
            manifest: { name: 'review-pack', version: '2.1.0' },
          }),
        ],
      }),
      adapters,
    )

    expect(surface).toEqual({
      kind: 'groups',
      groups: [
        {
          agentId: 'claude-code',
          agentName: 'Claude Code',
          count: 1,
          kindState: 'ok',
          rows: [
            {
              key: 'claude-code:plugins-root:~/.claude/plugins/build-tools:build-tools',
              agentId: 'claude-code',
              sourceId: 'plugins-root',
              name: 'build-tools',
              version: '1.2.0',
              description: 'Lint and bundle a release.',
              path: '~/.claude/plugins/build-tools',
              status: 'detected',
              isShadowed: false,
            },
          ],
        },
        {
          agentId: 'codex',
          agentName: 'Codex',
          count: 1,
          kindState: 'ok',
          rows: [
            {
              key: 'codex:plugins-root:~/.codex/plugins/cache/market/review-pack/2.1.0:review-pack',
              agentId: 'codex',
              sourceId: 'plugins-root',
              name: 'review-pack',
              version: '2.1.0',
              path: '~/.codex/plugins/cache/market/review-pack/2.1.0',
              status: 'detected',
              isShadowed: false,
            },
          ],
        },
      ],
    })
  })

  it('stops at name and location where the adapter reports summary detail', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [observation({ agentId: 'opencode', counts: { skill: 0, plugin: 2, mcp: 0 } })],
        installations: [
          pluginInstallation({
            agentId: 'opencode',
            name: 'guard',
            resourcePath: '~/.config/opencode/plugins/guard.ts',
            resolvedPath: '/fixture/.config/opencode/plugins/guard.ts',
          }),
          pluginInstallation({
            agentId: 'opencode',
            sourceId: 'plugins-config',
            name: '@scope/lint',
            resourcePath: '~/.config/opencode/opencode.json',
            resolvedPath: '/fixture/.config/opencode/opencode.json',
          }),
        ],
        // A manifest on disk cannot be shown for a summary adapter: the
        // capability, not the file, decides what the screen may say.
        resources: [
          pluginResource({
            agentId: 'opencode',
            name: 'guard',
            path: '~/.config/opencode/plugins/guard.ts',
            manifest: { name: 'guard', version: '9.9.9', description: 'A module with a manifest anyway.' },
          }),
        ],
      }),
      adapters,
    )

    expect(surface.kind).toBe('groups')
    if (surface.kind !== 'groups') return

    expect(surface.groups[0]?.rows).toEqual([
      {
        key: 'opencode:plugins-root:~/.config/opencode/plugins/guard.ts:guard',
        agentId: 'opencode',
        sourceId: 'plugins-root',
        name: 'guard',
        path: '~/.config/opencode/plugins/guard.ts',
        status: 'detected',
        isShadowed: false,
      },
      {
        key: 'opencode:plugins-config:~/.config/opencode/opencode.json:@scope/lint',
        agentId: 'opencode',
        sourceId: 'plugins-config',
        name: '@scope/lint',
        path: '~/.config/opencode/opencode.json',
        status: 'detected',
        isShadowed: false,
      },
    ])
  })

  it('degrades only the group whose plugin source could not be read', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [
          observation(),
          observation({
            agentId: 'codex',
            kinds: { skill: 'empty', plugin: 'unreadable', mcp: 'empty' },
            counts: { skill: 0, plugin: 0, mcp: 0 },
          }),
        ],
        problems: [
          {
            code: 'source-unreadable',
            severity: 'kind-unavailable',
            path: '~/.codex/plugins/cache/market',
            message: 'EACCES: permission denied',
          },
        ],
      }),
      adapters,
    )

    expect(surface.kind).toBe('groups')
    if (surface.kind !== 'groups') return

    expect(surface.groups.map((group) => [group.agentId, group.kindState, group.count])).toEqual([
      ['claude-code', 'ok', 1],
      ['codex', 'unreadable', 0],
    ])
    expect(surface.groups[1]).toMatchObject({
      kindState: 'unreadable',
      unreadableSourceId: 'plugins-root',
      rows: [],
    })
    expect(surface.groups[0]?.rows).toHaveLength(1)
  })

  it('marks a partial listing without dropping the plugins it did read', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [observation({ kinds: { skill: 'empty', plugin: 'partial', mcp: 'empty' } })],
        problems: [
          {
            code: 'truncated-listing',
            severity: 'kind-partial',
            path: '~/.claude/plugins',
            message: 'more than 10,000 entries',
          },
        ],
      }),
      adapters,
    )

    expect(surface.kind).toBe('groups')
    if (surface.kind !== 'groups') return

    expect(surface.groups[0]).toMatchObject({ kindState: 'partial', count: 1 })
    expect(surface.groups[0]?.rows).toHaveLength(1)
  })

  it('keeps a shadowed copy visible but out of the count', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [observation({ agentId: 'opencode', counts: { skill: 0, plugin: 1, mcp: 0 } })],
        installations: [
          pluginInstallation({
            agentId: 'opencode',
            name: 'guard',
            resourcePath: '~/.config/opencode/opencode.json',
            resolvedPath: '/fixture/.config/opencode/opencode.json',
            sourceId: 'plugins-config',
          }),
          pluginInstallation({
            agentId: 'opencode',
            name: 'guard',
            resourcePath: '~/.config/opencode/plugins/guard.ts',
            resolvedPath: '/fixture/.config/opencode/plugins/guard.ts',
            shadowedBy: 'plugins-config',
          }),
        ],
        resources: [],
      }),
      adapters,
    )

    expect(surface.kind).toBe('groups')
    if (surface.kind !== 'groups') return

    expect(surface.groups[0]?.count).toBe(1)
    expect(surface.groups[0]?.rows.map((row) => [row.sourceId, row.isShadowed])).toEqual([
      ['plugins-config', false],
      ['plugins-root', true],
    ])
  })

  it('carries a Broken plugin with the problem that made it Broken', () => {
    const problem: Problem = {
      code: 'missing-manifest',
      severity: 'resource-broken',
      path: '~/.claude/plugins/build-tools/.claude-plugin/plugin.json',
      message: 'the plugin has no manifest',
    }

    const surface = derivePluginsSurface(
      scanOf({
        installations: [pluginInstallation({ status: 'broken', problem })],
        resources: [pluginResource({ manifest: undefined })],
      }),
      adapters,
    )

    expect(surface.kind).toBe('groups')
    if (surface.kind !== 'groups') return

    expect(surface.groups[0]?.rows[0]).toMatchObject({ name: 'build-tools', status: 'broken', problem })
    expect(surface.groups[0]?.rows[0]?.version).toBeUndefined()
  })

  it('names every plugin folder that was read when nothing is installed', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [
          observation({
            kinds: { skill: 'empty', plugin: 'empty', mcp: 'empty' },
            counts: { skill: 0, plugin: 0, mcp: 0 },
          }),
          observation({
            agentId: 'opencode',
            kinds: { skill: 'empty', plugin: 'empty', mcp: 'empty' },
            counts: { skill: 0, plugin: 0, mcp: 0 },
          }),
        ],
        installations: [],
        resources: [],
      }),
      adapters,
    )

    expect(surface).toEqual({
      kind: 'empty',
      sources: [
        {
          agentId: 'claude-code',
          agentName: 'Claude Code',
          sourceId: 'plugins-root',
          path: '~/.claude/plugins',
        },
        {
          agentId: 'opencode',
          agentName: 'OpenCode',
          sourceId: 'plugins-root',
          path: '~/.config/opencode/plugins',
        },
        {
          agentId: 'opencode',
          agentName: 'OpenCode',
          sourceId: 'plugins-config',
          path: '~/.config/opencode/opencode.json',
        },
      ],
    })
  })

  it('keeps the rows of a readable source beside an unreadable sibling', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [
          observation({
            agentId: 'opencode',
            kinds: { skill: 'empty', plugin: 'unreadable', mcp: 'empty' },
            counts: { skill: 0, plugin: 1, mcp: 0 },
          }),
        ],
        installations: [
          pluginInstallation({
            agentId: 'opencode',
            sourceId: 'plugins-config',
            name: 'guard',
            resourcePath: '~/.config/opencode/opencode.json',
            resolvedPath: '/fixture/.config/opencode/opencode.json',
          }),
        ],
        resources: [],
        problems: [
          {
            code: 'source-unreadable',
            severity: 'kind-unavailable',
            path: '~/.config/opencode/plugins',
            message: 'EACCES: permission denied',
          },
        ],
      }),
      adapters,
    )

    expect(surface.kind).toBe('groups')
    if (surface.kind !== 'groups') return

    expect(surface.groups[0]).toMatchObject({
      kindState: 'unreadable',
      unreadableSourceId: 'plugins-root',
      count: 1,
    })
    expect(surface.groups[0]?.rows.map((row) => row.name)).toEqual(['guard'])
  })

  it('does not guess a source when no plugin problem names one', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [
          observation({
            agentId: 'codex',
            kinds: { skill: 'empty', plugin: 'unreadable', mcp: 'unreadable' },
            counts: { skill: 0, plugin: 0, mcp: 0 },
          }),
        ],
        installations: [],
        resources: [],
        problems: [
          {
            code: 'source-unreadable',
            severity: 'kind-unavailable',
            path: '~/.codex/config.toml',
            message: 'EACCES: permission denied',
          },
        ],
      }),
      adapters,
    )

    expect(surface.kind).toBe('groups')
    if (surface.kind !== 'groups') return

    expect(surface.groups[0]).toMatchObject({ kindState: 'unreadable' })
    expect(surface.groups[0]?.unreadableSourceId).toBeUndefined()
  })

  it('does not name a plugin folder for an agent that was never read', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [
          observation({
            available: false,
            kinds: { skill: 'unavailable', plugin: 'unavailable', mcp: 'unavailable' },
            counts: { skill: 0, plugin: 0, mcp: 0 },
          }),
        ],
        installations: [],
        resources: [],
      }),
      adapters,
    )

    expect(surface).toEqual({ kind: 'empty', sources: [] })
  })

  it('omits an agent whose folder was read and held nothing once another agent has plugins', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [
          observation(),
          observation({
            agentId: 'codex',
            kinds: { skill: 'empty', plugin: 'empty', mcp: 'empty' },
            counts: { skill: 0, plugin: 0, mcp: 0 },
          }),
        ],
      }),
      adapters,
    )

    expect(surface.kind).toBe('groups')
    if (surface.kind !== 'groups') return

    expect(surface.groups.map((group) => group.agentId)).toEqual(['claude-code'])
  })
})
