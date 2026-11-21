import { describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import type { AgentObservation, Problem, ScanResult } from '../../src/shared/scan'
import { deriveAgentsSurface } from '../../src/renderer/src/derive/agents'

const adapters: readonly AdapterDescriptor[] = [codexDescriptor, claudeCodeDescriptor]

const observation = (overrides: Partial<AgentObservation> = {}): AgentObservation => ({
  agentId: 'claude-code',
  available: true,
  kinds: { skill: 'ok', plugin: 'empty', mcp: 'empty' },
  counts: { skill: 2, plugin: 0, mcp: 0 },
  ...overrides,
})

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
    const surface = deriveAgentsSurface(null, adapters, ['claude-code', 'codex'])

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
    const surface = deriveAgentsSurface(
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
    const surface = deriveAgentsSurface(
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
    const surface = deriveAgentsSurface(scanOf([]), adapters, [])

    expect(surface.summary).toEqual({ kind: 'none-selected', total: 2, selected: 0, available: 0 })
    expect(surface.agents.every((agent) => !agent.isSelected)).toBe(true)
  })

  it('is the zero available state when no selected agent directory exists', () => {
    const surface = deriveAgentsSurface(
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

  it('treats a newly selected agent with no observation as unknown, not unavailable', () => {
    const surface = deriveAgentsSurface(scanOf([observation({ agentId: 'codex', available: false })]), adapters, [
      'claude-code',
      'codex',
    ])

    const claude = surface.agents.find((agent) => agent.agentId === 'claude-code')
    expect(claude?.isAvailable).toBeNull()
    expect(surface.summary).toEqual({ kind: 'awaiting-scan', total: 2, selected: 2, available: 0 })
  })

  it('marks only the unreadable kind and the source the scan named', () => {
    const surface = deriveAgentsSurface(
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
    expect(claude?.unreadableGroups.map((group) => group.kind)).toEqual(['skill'])
    expect(claude?.unreadableGroups[0]?.unreadableSourceId).toBe('skills-native')
    expect(claude?.groups.map((group) => [group.kind, group.state])).toEqual([
      ['skill', 'unreadable'],
      ['plugin', 'ok'],
      ['mcp', 'ok'],
    ])
  })
})
