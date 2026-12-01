import { describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import type { AgentObservation, Installation, ParsedResource, Problem, ScanResult } from '../../src/shared/scan'
import { derivePluginsSurface } from '../../src/renderer/src/derive/plugins'

/**
 * `plugins-ux.md`'s Plugins section: one flat list, one row per Installation.
 * Agent is not a heading, a shadowed copy stays visible, and the capability
 * decides whether a row carries manifest and bundle facts.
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
  it('is the no-scan state until the first scan lands', () => {
    expect(derivePluginsSurface(null, adapters)).toEqual({ kind: 'no-scan' })
  })

  it('is the no-agents state when nothing was selected', () => {
    expect(derivePluginsSurface(scanOf({ agents: [] }), adapters)).toEqual({ kind: 'no-agents' })
  })

  it('lists one row per Installation in registry order, then name, then path', () => {
    const surface = derivePluginsSurface(
      scanOf({
        agents: [
          observation(),
          observation({
            agentId: 'codex',
            counts: { skill: 0, plugin: 2, mcp: 0 },
          }),
        ],
        installations: [
          pluginInstallation({
            agentId: 'codex',
            name: 'review-pack',
            resourcePath: '~/.codex/plugins/cache/market/review-pack/2.1.0',
            resolvedPath: '/fixture/.codex/plugins/cache/market/review-pack/2.1.0',
          }),
          pluginInstallation({
            agentId: 'codex',
            name: 'build-tools',
            resourcePath: '~/.codex/plugins/cache/market/build-tools/1.0.0',
            resolvedPath: '/fixture/.codex/plugins/cache/market/build-tools/1.0.0',
          }),
          pluginInstallation(),
        ],
        resources: [
          pluginResource(),
          pluginResource({
            agentId: 'codex',
            name: 'review-pack',
            path: '~/.codex/plugins/cache/market/review-pack/2.1.0',
            manifest: { name: 'review-pack', version: '2.1.0' },
          }),
          pluginResource({
            agentId: 'codex',
            name: 'build-tools',
            path: '~/.codex/plugins/cache/market/build-tools/1.0.0',
            manifest: { name: 'build-tools', version: '1.0.0' },
          }),
        ],
      }),
      adapters,
    )

    expect(surface.kind).toBe('rows')
    if (surface.kind !== 'rows') return

    expect(surface.rows.map((row) => [row.agentId, row.name, row.path])).toEqual([
      ['claude-code', 'build-tools', '~/.claude/plugins/build-tools'],
      ['codex', 'build-tools', '~/.codex/plugins/cache/market/build-tools/1.0.0'],
      ['codex', 'review-pack', '~/.codex/plugins/cache/market/review-pack/2.1.0'],
    ])
    expect(surface.rows[0]).toEqual({
      key: 'claude-code:plugins-root:~/.claude/plugins/build-tools:build-tools',
      agentId: 'claude-code',
      agentName: 'Claude Code',
      sourceId: 'plugins-root',
      name: 'build-tools',
      version: '1.2.0',
      description: 'Lint and bundle a release.',
      path: '~/.claude/plugins/build-tools',
      status: 'detected',
      isShadowed: false,
      detail: 'full',
    })
  })

  it('carries bundle contents and its newest file time for a full-detail row', () => {
    const bundle = {
      contents: { skills: 2, commands: 1, agents: 0, hooks: 0, mcpServers: 1 },
      modifiedAt: '2026-11-20T12:00:00.000Z',
    }

    const surface = derivePluginsSurface(scanOf({ resources: [pluginResource({ bundle })] }), adapters)

    expect(surface.kind).toBe('rows')
    if (surface.kind !== 'rows') return
    expect(surface.rows[0]).toMatchObject({ detail: 'full', contents: bundle.contents, modifiedAt: bundle.modifiedAt })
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
        // Facts on disk cannot be shown for a summary adapter: the capability,
        // not the file, decides what the screen may say.
        resources: [
          pluginResource({
            agentId: 'opencode',
            name: 'guard',
            path: '~/.config/opencode/plugins/guard.ts',
            manifest: { name: 'guard', version: '9.9.9', description: 'A module with a manifest anyway.' },
            bundle: {
              contents: { skills: 1, commands: 0, agents: 0, hooks: 0, mcpServers: 0 },
              modifiedAt: '2026-11-20T12:00:00.000Z',
            },
          }),
        ],
      }),
      adapters,
    )

    expect(surface.kind).toBe('rows')
    if (surface.kind !== 'rows') return

    expect(surface.rows.map((row) => row.detail)).toEqual(['summary', 'summary'])
    expect(surface.rows[0]?.version).toBeUndefined()
    expect(surface.rows[0]?.description).toBeUndefined()
    expect(surface.rows[0]?.contents).toBeUndefined()
    expect(surface.rows[0]?.modifiedAt).toBeUndefined()
  })

  it('keeps a shadowed copy visible and counts it as a row', () => {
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

    expect(surface.kind).toBe('rows')
    if (surface.kind !== 'rows') return

    expect(surface.rows).toHaveLength(2)
    expect(surface.rows.map((row) => [row.sourceId, row.isShadowed])).toEqual([
      ['plugins-config', false],
      ['plugins-root', true],
    ])
    expect(surface.rows.find((row) => row.isShadowed)?.precedencePath).toBe('~/.config/opencode/opencode.json')
  })

  it('warns once for an unreadable plugin source and keeps a readable sibling’s rows', () => {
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

    expect(surface.kind).toBe('rows')
    if (surface.kind !== 'rows') return

    expect(surface.rows.map((row) => row.name)).toEqual(['guard'])
    expect(surface.warnings).toEqual([
      {
        agentId: 'opencode',
        agentName: 'OpenCode',
        sourceId: 'plugins-root',
        path: '~/.config/opencode/plugins',
        reason: 'unreadable',
      },
    ])
  })

  it('warns for a partial listing without dropping the plugins it did read', () => {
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

    expect(surface.kind).toBe('rows')
    if (surface.kind !== 'rows') return

    expect(surface.rows).toHaveLength(1)
    expect(surface.warnings).toEqual([
      {
        agentId: 'claude-code',
        agentName: 'Claude Code',
        sourceId: 'plugins-root',
        path: '~/.claude/plugins',
        reason: 'partial',
      },
    ])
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

    expect(surface.kind).toBe('rows')
    if (surface.kind !== 'rows') return
    expect(surface.warnings).toEqual([])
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

    expect(surface.kind).toBe('rows')
    if (surface.kind !== 'rows') return

    expect(surface.rows[0]).toMatchObject({ name: 'build-tools', status: 'broken', problem })
    expect(surface.rows[0]?.version).toBeUndefined()
  })

  it('names every plugin folder an available agent reads, even when the list is empty', () => {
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
      kind: 'rows',
      rows: [],
      warnings: [],
      sources: [
        {
          agentId: 'claude-code',
          agentName: 'Claude Code',
          sourceId: 'plugins-root',
          path: '~/.claude/plugins',
          isFolder: true,
        },
        {
          agentId: 'opencode',
          agentName: 'OpenCode',
          sourceId: 'plugins-root',
          path: '~/.config/opencode/plugins',
          isFolder: true,
        },
        {
          agentId: 'opencode',
          agentName: 'OpenCode',
          sourceId: 'plugins-config',
          path: '~/.config/opencode/opencode.json',
          isFolder: false,
        },
      ],
    })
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

    expect(surface).toEqual({ kind: 'rows', rows: [], warnings: [], sources: [] })
  })
})
