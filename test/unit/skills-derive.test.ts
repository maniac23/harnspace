import { describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import type { AgentObservation, Installation, ParsedResource, ScanResult } from '../../src/shared/scan'
import { deriveSkillRows, deriveSkillsSurface } from '../../src/renderer/src/derive/skills'

const codexDescriptor: AdapterDescriptor = {
  agentId: 'codex',
  displayName: 'Codex',
  rootPath: ['~/.codex'],
  capabilities: { skill: 'read', plugin: 'none', mcp: 'none' },
  sources: [
    {
      id: 'skills-native',
      kind: 'skill',
      path: '~/.agents/skills',
      role: 'native',
      shape: 'dir',
      format: 'skill-md',
      layout: 'skill-dir',
    },
  ],
}

const installation = (overrides: Partial<Installation> = {}): Installation => ({
  agentId: 'claude-code',
  sourceId: 'skills-native',
  role: 'native',
  kind: 'skill',
  name: 'deploy',
  resourcePath: '~/.claude/skills/deploy',
  resolvedPath: '/fixture/.claude/skills/deploy',
  status: 'detected',
  ...overrides,
})

const resource = (overrides: Partial<ParsedResource> = {}): ParsedResource => ({
  agentId: 'claude-code',
  kind: 'skill',
  sourceId: 'skills-native',
  id: 'deploy',
  name: 'deploy',
  description: 'Ship a release.',
  path: '~/.claude/skills/deploy',
  files: ['~/.claude/skills/deploy/SKILL.md'],
  ...overrides,
})

const observation = (overrides: Partial<AgentObservation> = {}): AgentObservation => ({
  agentId: 'claude-code',
  available: true,
  kinds: { skill: 'ok', plugin: 'empty', mcp: 'empty' },
  counts: { skill: 1, plugin: 0, mcp: 0 },
  ...overrides,
})

const scanOf = (options: {
  installations?: Installation[]
  resources?: ParsedResource[]
  agents?: AgentObservation[]
}): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-21T10:00:00.000Z',
  completedAt: '2026-11-21T10:00:01.000Z',
  agents: options.agents ?? [observation()],
  resources: options.resources ?? [resource()],
  installations: options.installations ?? [installation()],
  problems: [],
  counters: {
    filesRead: 1,
    sourcesRead: 1,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: 1,
    shadowed: 0,
  },
})

describe('the Skills rows', () => {
  it('carries the name, description and worst status, and sorts by normalised name', () => {
    const scan = scanOf({
      installations: [
        installation({ name: 'Review', resourcePath: '~/.claude/skills/review', resolvedPath: '/fixture/review' }),
        installation({ status: 'managed' }),
      ],
      resources: [
        resource({ name: 'Review', path: '~/.claude/skills/review', description: 'Review a diff.' }),
        resource(),
      ],
    })

    expect(deriveSkillRows(scan)).toEqual([
      { key: 'deploy', name: 'deploy', description: 'Ship a release.', status: 'managed' },
      { key: 'review', name: 'Review', description: 'Review a diff.', status: 'detected' },
    ])
  })

  it('summarises one skill across agents by the worst non-shadowed status and the first agent’s spelling', () => {
    const scan = scanOf({
      agents: [
        observation({ agentId: 'claude-code' }),
        observation({ agentId: 'codex', counts: { skill: 1, plugin: 0, mcp: 0 } }),
      ],
      installations: [
        installation({ agentId: 'codex', sourceId: 'skills-native', status: 'drifted', name: 'Deploy' }),
        installation({ name: 'deploy', status: 'broken' }),
      ],
    })

    expect(deriveSkillRows(scan)).toEqual([
      { key: 'deploy', name: 'deploy', description: 'Ship a release.', status: 'broken' },
    ])
  })

  it('leaves a shadowed copy out, so only a live Installation can make a row', () => {
    const scan = scanOf({
      installations: [installation({ shadowedBy: 'skills-compat' })],
    })

    expect(deriveSkillRows(scan)).toEqual([])
  })

  it('omits the description rather than inventing one', () => {
    const scan = scanOf({ resources: [resource({ description: undefined })] })

    expect(deriveSkillRows(scan)).toEqual([{ key: 'deploy', name: 'deploy', status: 'detected' }])
  })
})

describe('the Skills surface', () => {
  const adapters = [claudeCodeDescriptor, codexDescriptor]

  it('is the no-scan state until the first import lands', () => {
    expect(deriveSkillsSurface(null, adapters)).toEqual({ kind: 'no-scan' })
  })

  it('shows rows when the scan produced any', () => {
    const surface = deriveSkillsSurface(scanOf({}), adapters)

    expect(surface).toEqual({
      kind: 'rows',
      rows: [expect.objectContaining({ name: 'deploy' })],
      warnings: [],
    })
  })

  it('keeps the rows and warns when another source could not be read', () => {
    const surface = deriveSkillsSurface(
      scanOf({
        agents: [
          observation(),
          observation({
            agentId: 'codex',
            kinds: { skill: 'unreadable', plugin: 'empty', mcp: 'empty' },
            counts: { skill: 0, plugin: 0, mcp: 0 },
          }),
        ],
      }),
      adapters,
    )

    expect(surface.kind).toBe('rows')
    if (surface.kind !== 'rows') return
    expect(surface.rows.map((row) => row.name)).toEqual(['deploy'])
    expect(surface.warnings).toEqual([
      {
        source: expect.objectContaining({ agentId: 'codex', path: '~/.agents/skills', kindState: 'unreadable' }),
        reason: 'unreadable',
      },
    ])
  })

  it('treats a partial kind as a warning rather than a clean read', () => {
    const surface = deriveSkillsSurface(
      scanOf({
        agents: [observation({ kinds: { skill: 'partial', plugin: 'empty', mcp: 'empty' } })],
      }),
      adapters,
    )

    expect(surface.kind).toBe('rows')
    if (surface.kind !== 'rows') return
    expect(surface.warnings).toEqual([expect.objectContaining({ reason: 'partial' })])
  })

  it('names the source to reveal when the folder was read and held nothing', () => {
    const surface = deriveSkillsSurface(
      scanOf({
        installations: [],
        resources: [],
        agents: [
          observation({
            kinds: { skill: 'empty', plugin: 'empty', mcp: 'empty' },
            counts: { skill: 0, plugin: 0, mcp: 0 },
          }),
        ],
      }),
      adapters,
    )

    expect(surface).toEqual({
      kind: 'empty',
      sources: [
        expect.objectContaining({
          agentId: 'claude-code',
          agentName: 'Claude Code',
          sourceId: 'skills-native',
          path: '~/.claude/skills',
          kindState: 'empty',
        }),
      ],
      warnings: [],
    })
  })

  it('is an error, not an empty result, when the folder could not be read', () => {
    const surface = deriveSkillsSurface(
      scanOf({
        installations: [],
        resources: [],
        agents: [
          observation({
            kinds: { skill: 'unreadable', plugin: 'empty', mcp: 'empty' },
            counts: { skill: 0, plugin: 0, mcp: 0 },
          }),
        ],
      }),
      adapters,
    )

    expect(surface.kind).toBe('error')
    if (surface.kind !== 'error') return
    expect(surface.sources).toEqual([
      expect.objectContaining({ agentId: 'claude-code', path: '~/.claude/skills', kindState: 'unreadable' }),
    ])
  })
})
