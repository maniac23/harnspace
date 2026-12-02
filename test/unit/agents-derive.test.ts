import { describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { cursorDescriptor } from '../../src/main/adapters/cursor/descriptor'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import type { AgentId } from '../../src/shared/agents'
import type { AgentObservation, Problem, ScanResult } from '../../src/shared/scan'
import {
  agentReadOnlyReason,
  deriveAgentsSurface,
  kindDegradations,
  type AgentsSurface,
} from '../../src/renderer/src/derive/agents'
import { availabilityOf, installation } from '../support/scan-fixtures'

const adapters: readonly AdapterDescriptor[] = [codexDescriptor, claudeCodeDescriptor]

const observation = (overrides: Partial<AgentObservation> = {}): AgentObservation => ({
  agentId: 'claude-code',
  available: true,
  kinds: { skill: 'ok', plugin: 'empty', mcp: 'empty' },
  counts: { skill: 2, plugin: 0, mcp: 0 },
  ...overrides,
})

/** The live facts a fixture scan implies; an unobserved agent has no fact. */
const surfaceOf = (
  scan: ScanResult | null,
  registry: readonly AdapterDescriptor[],
  selection: readonly AgentId[],
): AgentsSurface => deriveAgentsSurface(scan, registry, selection, availabilityOf(scan))

const scanOf = (agents: readonly AgentObservation[], problems: readonly Problem[] = []): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-21T10:00:00.000Z',
  completedAt: '2026-11-21T10:00:01.000Z',
  agents: [...agents],
  resources: [],
  installations: [],
  problems: [...problems],
  counters: {
    filesRead: 0,
    sourcesRead: 0,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: 0,
    shadowed: 0,
  },
})

describe('the Agents surface', () => {
  it('lists every registry agent in registry order before any scan', () => {
    const surface = surfaceOf(null, adapters, ['claude-code', 'codex'])

    expect(surface.summary).toEqual({ kind: 'no-scan', total: 2, selected: 2, available: 0 })
    expect(surface.agents.map((agent) => agent.name)).toEqual(['Claude Code', 'Codex'])
    expect(surface.agents.every((agent) => agent.isAvailable === null && agent.isSelected)).toBe(true)
    expect(surface.agents[0]?.counts).toEqual({ skill: 0, plugin: 0, mcp: 0 })
    expect(surface.agents[0]?.groups.map((group) => group.paths.map((path) => path.path))).toEqual([
      ['~/.claude/skills'],
      ['~/.claude/plugins'],
      ['~/.claude.json'],
    ])
  })

  it('reports availability, per-kind counts and the resolved paths from the scan', () => {
    const surface = surfaceOf(
      scanOf([
        observation({ agentId: 'codex', available: true, counts: { skill: 4, plugin: 1, mcp: 2 } }),
        observation({
          agentId: 'claude-code',
          available: false,
          kinds: { skill: 'unavailable', plugin: 'unavailable', mcp: 'unavailable' },
          counts: { skill: 0, plugin: 0, mcp: 0 },
        }),
      ]),
      adapters,
      ['claude-code', 'codex'],
    )

    expect(surface.summary).toEqual({ kind: 'some', total: 2, selected: 2, available: 1 })

    const codex = surface.agents.find((agent) => agent.agentId === 'codex')
    expect(codex).toMatchObject({
      name: 'Codex',
      isSelected: true,
      isAvailable: true,
      counts: { skill: 4, plugin: 1, mcp: 2 },
    })
    expect(codex?.groups.map((group) => [group.kind, group.count, group.paths[0]?.path])).toEqual([
      ['skill', 4, '~/.agents/skills'],
      ['plugin', 1, '~/.codex/plugins/cache'],
      ['mcp', 2, '~/.codex/config.toml'],
    ])

    const claude = surface.agents.find((agent) => agent.agentId === 'claude-code')
    expect(claude).toMatchObject({ isAvailable: false, counts: { skill: 0, plugin: 0, mcp: 0 } })
  })

  it('keeps a deselected agent on the screen without counting it as available', () => {
    const surface = surfaceOf(
      scanOf([
        observation({ agentId: 'codex', counts: { skill: 3, plugin: 0, mcp: 1 } }),
        observation({ agentId: 'claude-code', counts: { skill: 7, plugin: 2, mcp: 4 } }),
      ]),
      adapters,
      ['codex'],
    )

    expect(surface.summary).toEqual({ kind: 'some', total: 2, selected: 1, available: 1 })
    expect(surface.agents.find((agent) => agent.agentId === 'claude-code')).toMatchObject({
      isSelected: false,
      isAvailable: true,
    })
  })

  it('is the zero selected state when the selection is empty', () => {
    const surface = surfaceOf(scanOf([]), adapters, [])

    expect(surface.summary).toEqual({ kind: 'none-selected', total: 2, selected: 0, available: 0 })
    expect(surface.agents.every((agent) => !agent.isSelected)).toBe(true)
  })

  it('is the zero available state when no selected agent directory exists', () => {
    const surface = surfaceOf(
      scanOf([
        observation({
          agentId: 'claude-code',
          available: false,
          kinds: { skill: 'unavailable', plugin: 'unavailable', mcp: 'unavailable' },
          counts: { skill: 0, plugin: 0, mcp: 0 },
        }),
      ]),
      adapters,
      ['claude-code'],
    )

    expect(surface.summary).toEqual({ kind: 'none-available', total: 2, selected: 1, available: 0 })
  })

  it('treats an agent with no live availability fact as unknown, not unavailable', () => {
    const surface = surfaceOf(scanOf([observation({ agentId: 'codex', available: false })]), adapters, [
      'claude-code',
      'codex',
    ])

    const claude = surface.agents.find((agent) => agent.agentId === 'claude-code')
    expect(claude?.isAvailable).toBeNull()
    expect(surface.summary).toEqual({ kind: 'awaiting-scan', total: 2, selected: 2, available: 0 })
  })

  it('marks only the unreadable kind and the source the scan named', () => {
    const surface = surfaceOf(
      scanOf(
        [
          observation({
            available: true,
            kinds: { skill: 'unreadable', plugin: 'ok', mcp: 'ok' },
            counts: { skill: 0, plugin: 1, mcp: 2 },
          }),
        ],
        [
          {
            code: 'source-unreadable',
            severity: 'kind-unavailable',
            path: '~/.claude/skills',
            message: 'permission denied',
          },
        ],
      ),
      adapters,
      ['claude-code'],
    )

    const claude = surface.agents.find((agent) => agent.agentId === 'claude-code')
    const skill = claude?.groups.find((group) => group.kind === 'skill')
    expect(skill?.state).toBe('unreadable')
    expect(skill?.degradedSource).toEqual({
      sourceId: 'skills-native',
      path: '~/.claude/skills',
      problemCode: 'source-unreadable',
    })
    expect(claude?.groups.map((group) => [group.kind, group.state])).toEqual([
      ['skill', 'unreadable'],
      ['plugin', 'ok'],
      ['mcp', 'ok'],
    ])
    expect(claude?.groups.find((group) => group.kind === 'plugin')?.degradedSource).toBeUndefined()
  })

  it('names the source each degraded kind came from and keeps the kinds apart', () => {
    const surface = surfaceOf(
      scanOf(
        [
          observation({
            kinds: { skill: 'unreadable', plugin: 'partial', mcp: 'ok' },
            counts: { skill: 3, plugin: 1, mcp: 2 },
          }),
        ],
        [
          {
            code: 'source-unreadable',
            severity: 'kind-unavailable',
            path: '~/.claude/skills',
            message: 'permission denied',
          },
          {
            code: 'truncated-listing',
            severity: 'kind-partial',
            path: '~/.claude/plugins',
            message: 'more than 10,000 entries',
          },
        ],
      ),
      adapters,
      ['claude-code'],
    )

    expect(kindDegradations(surface)).toEqual({
      skill: [
        {
          agentId: 'claude-code',
          agentName: 'Claude Code',
          state: 'unreadable',
          sourceId: 'skills-native',
          path: '~/.claude/skills',
          problemCode: 'source-unreadable',
        },
      ],
      plugin: [
        {
          agentId: 'claude-code',
          agentName: 'Claude Code',
          state: 'partial',
          sourceId: 'plugins-root',
          path: '~/.claude/plugins',
          problemCode: 'truncated-listing',
        },
      ],
      mcp: [],
    })
  })

  it('reports a degradation only for an agent that is selected now', () => {
    const surface = surfaceOf(
      scanOf(
        [
          observation({ agentId: 'claude-code', kinds: { skill: 'unreadable', plugin: 'ok', mcp: 'ok' } }),
          observation({ agentId: 'codex', kinds: { skill: 'partial', plugin: 'ok', mcp: 'ok' } }),
        ],
        [
          {
            code: 'source-unreadable',
            severity: 'kind-unavailable',
            path: '~/.claude/skills',
            message: 'permission denied',
          },
          {
            code: 'truncated-listing',
            severity: 'kind-partial',
            path: '~/.agents/skills',
            message: 'more than 10,000 entries',
          },
        ],
      ),
      adapters,
      ['claude-code'],
    )

    expect(kindDegradations(surface).skill).toEqual([
      {
        agentId: 'claude-code',
        agentName: 'Claude Code',
        state: 'unreadable',
        sourceId: 'skills-native',
        path: '~/.claude/skills',
        problemCode: 'source-unreadable',
      },
    ])
    expect(surface.agents.find((agent) => agent.agentId === 'codex')?.isSelected).toBe(false)
  })

  it('still marks a degraded kind when the scan named no source', () => {
    const surface = surfaceOf(
      scanOf([observation({ kinds: { skill: 'partial', plugin: 'ok', mcp: 'ok' } })]),
      adapters,
      ['claude-code'],
    )

    expect(kindDegradations(surface).skill).toEqual([
      { agentId: 'claude-code', agentName: 'Claude Code', state: 'partial' },
    ])
  })

  it('carries the descriptor verification fact, and Cursor says what is unproven', () => {
    const claude = surfaceOf(null, adapters, ['claude-code']).agents.find((agent) => agent.agentId === 'claude-code')
    expect(claude?.verification).toEqual({ status: 'verified' })

    const cursor = surfaceOf(null, [cursorDescriptor], ['cursor']).agents[0]
    expect(cursor?.verification).toEqual({
      status: 'unverified',
      note: expect.stringContaining('~/.cursor/mcp.json'),
    })
  })

  it('reports the descriptor capability for every kind', () => {
    const claude = surfaceOf(null, adapters, ['claude-code']).agents.find((agent) => agent.agentId === 'claude-code')
    expect(claude?.groups.map((group) => [group.kind, group.capability])).toEqual([
      ['skill', 'read+write'],
      ['plugin', 'read'],
      ['mcp', 'read'],
    ])
    expect(claude?.groups.find((group) => group.kind === 'plugin')?.readOnlyReason).toContain(
      'no write path for plugins',
    )
    expect(claude?.groups.find((group) => group.kind === 'skill')?.readOnlyReason).toBeUndefined()

    const cursor = surfaceOf(null, [cursorDescriptor], ['cursor']).agents[0]
    expect(cursor?.groups.map((group) => group.capability)).toEqual(['read', 'read', 'read'])
  })

  it('explains a read-only kind without making it look disabled', () => {
    expect(agentReadOnlyReason('Cursor', 'skill')).toBe(
      'Read-only: Harnspace has no write path for Cursor’s skills. It lists them and never changes them, so Cursor is absent from install targets and its Installation cards have no Remove… option.',
    )
    expect(agentReadOnlyReason('Claude Code', 'plugin')).toContain('no write path for plugins')
    expect(agentReadOnlyReason('Claude Code', 'mcp')).toContain('no write path for MCP')
  })

  it('counts the Broken installations of a kind and explains them in one line', () => {
    const scan: ScanResult = {
      ...scanOf([observation({ counts: { skill: 7, plugin: 2, mcp: 1 } })]),
      installations: [
        installation({
          name: 'store',
          status: 'broken',
          problem: {
            code: 'missing-manifest',
            severity: 'resource-broken',
            path: '~/.claude/skills/store',
            message: 'ENOENT',
          },
        }),
      ],
    }

    const surface = surfaceOf(scan, adapters, ['claude-code'])
    const skill = surface.agents[0]?.groups.find((group) => group.kind === 'skill')
    expect(skill?.broken).toEqual({
      count: 1,
      note: 'store: There is no SKILL.md in this folder; the other 6 were read.',
    })
    expect(surface.agents[0]?.groups.find((group) => group.kind === 'plugin')?.broken).toBeUndefined()
  })

  it('explains every Broken installation in the kind note', () => {
    const scan: ScanResult = {
      ...scanOf([observation({ counts: { skill: 4, plugin: 0, mcp: 0 } })]),
      installations: [
        installation({
          name: 'store',
          status: 'broken',
          problem: {
            code: 'missing-manifest',
            severity: 'resource-broken',
            path: '~/.claude/skills/store',
            message: 'ENOENT',
          },
        }),
        installation({
          name: 'helper',
          status: 'broken',
          resourcePath: '~/.claude/skills/helper',
          problem: {
            code: 'parse-error',
            severity: 'resource-broken',
            path: '~/.claude/skills/helper/SKILL.md',
            message: 'frontmatter',
          },
        }),
        installation({ name: 'release', status: 'detected' }),
        installation({ name: 'deploy', status: 'detected' }),
      ],
    }

    const surface = surfaceOf(scan, adapters, ['claude-code'])
    const skill = surface.agents[0]?.groups.find((group) => group.kind === 'skill')
    expect(skill?.broken?.note).toBe(
      'store: There is no SKILL.md in this folder; helper: The frontmatter could not be parsed; the other 2 were read.',
    )
  })

  it('does not count a shadowed Broken installation as the visible one', () => {
    const scan: ScanResult = {
      ...scanOf([observation({ counts: { skill: 2, plugin: 0, mcp: 0 } })]),
      installations: [
        installation({ status: 'broken' }),
        installation({ status: 'broken', name: 'store-copy', shadowedBy: 'store' }),
      ],
    }

    const surface = surfaceOf(scan, adapters, ['claude-code'])
    expect(surface.agents[0]?.groups.find((group) => group.kind === 'skill')?.broken?.count).toBe(1)
  })
})
