import { describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import type { AgentObservation, Installation, ParsedResource, ScanResult } from '../../src/shared/scan'
import {
  countFacets,
  deriveSkillDetail,
  deriveSkillRows,
  deriveSkillsSurface,
  matchesFacet,
  STATUS_FACETS,
  type SkillRow,
} from '../../src/renderer/src/derive/skills'

const codexDescriptor: AdapterDescriptor = {
  agentId: 'codex',
  displayName: 'Codex',
  verification: { status: 'verified' },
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
  files: [{ path: '~/.claude/skills/deploy/SKILL.md', size: 320 }],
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

  it('moves the summary when a shadowed copy becomes the live one', () => {
    const shadowed = installation({ status: 'broken', shadowedBy: 'skills-native' })
    const live = installation({ status: 'managed', agentId: 'codex', sourceId: 'skills-native' })

    expect(deriveSkillRows(scanOf({ installations: [shadowed, live] }))[0]?.status).toBe('managed')
    expect(deriveSkillRows(scanOf({ installations: [{ ...shadowed, shadowedBy: undefined }, live] }))[0]?.status).toBe(
      'broken',
    )
  })

  it('omits the description rather than inventing one', () => {
    const scan = scanOf({ resources: [resource({ description: undefined })] })

    expect(deriveSkillRows(scan)).toEqual([{ key: 'deploy', name: 'deploy', status: 'detected' }])
  })
})

describe('a skill detail', () => {
  const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor]
  const claudeResource = resource({
    path: '~/.claude/skills/deploy',
    files: [
      { path: '~/.claude/skills/deploy/SKILL.md', size: 320 },
      { path: '~/.claude/skills/deploy/scripts/run.sh', size: 80 },
    ],
    frontmatter: { name: 'deploy', description: 'Ship a release.', version: '1.4.0' },
    treeHash: 'sha256:same',
  })
  const opencodeResource = resource({
    agentId: 'opencode',
    sourceId: 'skills-native',
    path: '~/.config/opencode/skills/deploy',
    files: [{ path: '~/.config/opencode/skills/deploy/SKILL.md', size: 320 }],
    treeHash: 'sha256:same',
  })

  it('shows the header, relative files, frontmatter and every Installation with its captions', () => {
    const scan = scanOf({
      resources: [claudeResource, opencodeResource],
      installations: [
        installation({
          status: 'managed',
          managed: { installedAt: '2026-11-12T09:14:00.000Z', origin: '/src/deploy' },
        }),
        installation({
          agentId: 'codex',
          sourceId: 'skills-compat-claude',
          role: 'compat',
          shadowedBy: 'skills-native',
        }),
        installation({
          agentId: 'opencode',
          sourceId: 'skills-native',
          resourcePath: '~/.config/opencode/skills/deploy',
          resolvedPath: '/fixture/.config/opencode/skills/deploy',
        }),
      ],
    })

    expect(deriveSkillDetail(scan, 'deploy', adapters)).toEqual({
      key: 'deploy',
      name: 'deploy',
      description: 'Ship a release.',
      agents: 2,
      primaryPath: '~/.claude/skills/deploy',
      files: [
        { path: 'SKILL.md', size: 320 },
        { path: 'scripts/run.sh', size: 80 },
      ],
      frontmatter: [
        { key: 'name', value: 'deploy' },
        { key: 'description', value: 'Ship a release.' },
        { key: 'version', value: '1.4.0' },
      ],
      installations: [
        {
          key: 'claude-code:skills-native:~/.claude/skills/deploy',
          agentId: 'claude-code',
          agentName: 'Claude Code',
          sourceId: 'skills-native',
          role: 'native',
          path: '~/.claude/skills/deploy',
          status: 'managed',
          isShadowed: false,
          managed: { installedAt: '2026-11-12T09:14:00.000Z', origin: '/src/deploy' },
        },
        {
          key: 'codex:skills-compat-claude:~/.claude/skills/deploy',
          agentId: 'codex',
          agentName: 'Codex',
          sourceId: 'skills-compat-claude',
          role: 'compat',
          path: '~/.claude/skills/deploy',
          status: 'detected',
          isShadowed: true,
        },
        {
          key: 'opencode:skills-native:~/.config/opencode/skills/deploy',
          agentId: 'opencode',
          agentName: 'OpenCode',
          sourceId: 'skills-native',
          role: 'native',
          path: '~/.config/opencode/skills/deploy',
          status: 'detected',
          isShadowed: false,
          identicalTo: 'Claude Code',
        },
      ],
    })
  })

  it('names the copy that takes precedence on a shadowed Installation when the scan holds it', () => {
    const scan = scanOf({
      resources: [
        resource({
          agentId: 'codex',
          sourceId: 'skills-native',
          path: '~/.agents/skills/deploy',
          files: [{ path: '~/.agents/skills/deploy/SKILL.md', size: 320 }],
        }),
      ],
      installations: [
        installation({
          agentId: 'codex',
          sourceId: 'skills-native',
          resourcePath: '~/.agents/skills/deploy',
          resolvedPath: '/fixture/.agents/skills/deploy',
        }),
        installation({
          agentId: 'codex',
          sourceId: 'skills-compat-claude',
          role: 'compat',
          shadowedBy: 'skills-native',
        }),
      ],
    })

    const detail = deriveSkillDetail(scan, 'deploy', adapters)

    expect(detail?.installations.map((installation) => installation.isShadowed)).toEqual([false, true])
    expect(detail?.installations[1]?.precedencePath).toBe('~/.agents/skills/deploy')
    expect(detail?.installations[0]?.precedencePath).toBeUndefined()
  })

  it('carries the Broken problem from a live Installation and never the body', () => {
    const scan = scanOf({
      installations: [
        installation({
          status: 'broken',
          problem: {
            code: 'missing-required-field',
            severity: 'resource-broken',
            path: '~/.claude/skills/deploy/SKILL.md',
            message: 'description is required, and this SKILL.md has none',
          },
        }),
      ],
    })

    const detail = deriveSkillDetail(scan, 'deploy', adapters)

    expect(detail?.problem?.message).toBe('description is required, and this SKILL.md has none')
    expect(detail?.installations[0]).toMatchObject({ status: 'broken' })
  })

  it('is undefined for a name no Installation carries', () => {
    expect(deriveSkillDetail(scanOf({}), 'missing', adapters)).toBeUndefined()
  })
})

describe('the status facets', () => {
  const rows: readonly SkillRow[] = [
    { key: 'deploy', name: 'deploy', status: 'managed' },
    { key: 'review', name: 'Review', status: 'detected' },
    { key: 'release', name: 'release', status: 'broken' },
    { key: 'staging', name: 'staging', status: 'drifted' },
  ]

  it('narrows to one status and pairs Drifted with Broken under Issues', () => {
    expect(STATUS_FACETS).toEqual(['all', 'managed', 'detected', 'issues'])
    expect(matchesFacet('managed', 'all')).toBe(true)
    expect(matchesFacet('managed', 'managed')).toBe(true)
    expect(matchesFacet('managed', 'issues')).toBe(false)
    expect(matchesFacet('drifted', 'issues')).toBe(true)
    expect(matchesFacet('broken', 'issues')).toBe(true)
  })

  it('counts each chip over the rows it would show', () => {
    expect(countFacets(rows)).toEqual({ all: 4, managed: 1, detected: 1, issues: 2 })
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
