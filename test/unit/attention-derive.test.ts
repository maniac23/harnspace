import { describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import type { RecoverySummary } from '../../src/shared/journal'
import type { ScanResult } from '../../src/shared/scan'
import { deriveAttentionSurface } from '../../src/renderer/src/derive/attention'
import { PENDING_ROUTE_PATHS, SHIPPED_ROUTE_PATHS } from '../../src/renderer/src/routes'
import { installation } from '../support/scan-fixtures'

const scanOf = (installations: ScanResult['installations']): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-21T10:00:00.000Z',
  completedAt: '2026-11-21T10:00:01.000Z',
  agents: [],
  resources: [],
  installations,
  problems: [],
  counters: {
    filesRead: 0,
    sourcesRead: 0,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: installations.length,
    shadowed: 0,
  },
})

const adapters: readonly AdapterDescriptor[] = [claudeCodeDescriptor, codexDescriptor]

const routePatterns = [...Object.values(SHIPPED_ROUTE_PATHS), ...Object.values(PENDING_ROUTE_PATHS)]
const matchesRoute = (pattern: string, path: string): boolean =>
  new RegExp(`^${pattern.replace(/\/:([A-Za-z]+)\?/g, '(?:/[^/]+)?').replace(/:([A-Za-z]+)/g, '[^/]+')}$`).test(path)

describe('the attention list', () => {
  it('is the no-scan state until the first import lands', () => {
    expect(deriveAttentionSurface(null, adapters)).toEqual({ kind: 'no-scan' })
  })

  it('is clear when every Installation is Detected or Managed', () => {
    const scan = scanOf([
      installation({ status: 'detected' }),
      installation({ name: 'review', resourcePath: '~/.claude/skills/review', status: 'managed' }),
    ])

    expect(deriveAttentionSurface(scan, adapters)).toEqual({ kind: 'clear' })
  })

  it('carries only Broken and Drifted live Installations, Broken first', () => {
    const scan = scanOf([
      installation({ name: 'review', resourcePath: '~/.claude/skills/review', status: 'drifted' }),
      installation({
        agentId: 'codex',
        sourceId: 'skills-native',
        name: 'deploy',
        resourcePath: '~/.agents/skills/deploy',
        resolvedPath: '/fixture/.agents/skills/deploy',
        status: 'broken',
        problem: {
          code: 'parse-error',
          severity: 'resource-broken',
          path: '~/.agents/skills/deploy/SKILL.md',
          message: 'the file has no YAML frontmatter',
        },
      }),
      installation({ name: 'shadowed', status: 'broken', shadowedBy: 'skills-compat' }),
      installation({ name: 'ordinary', status: 'managed' }),
    ])

    expect(deriveAttentionSurface(scan, adapters)).toEqual({
      kind: 'conditions',
      rows: [
        {
          key: 'codex\0skills-native\0skill\0deploy\0~/.agents/skills/deploy',
          agentId: 'codex',
          agentName: 'Codex',
          sourceId: 'skills-native',
          kind: 'skill',
          kindLabel: 'Skill',
          name: 'deploy',
          status: 'broken',
          path: '~/.agents/skills/deploy',
          href: '/skills/deploy?agent=codex&source=skills-native',
          problemMessage: 'The frontmatter could not be parsed.',
        },
        {
          key: 'claude-code\0skills-native\0skill\0review\0~/.claude/skills/review',
          agentId: 'claude-code',
          agentName: 'Claude Code',
          sourceId: 'skills-native',
          kind: 'skill',
          kindLabel: 'Skill',
          name: 'review',
          status: 'drifted',
          path: '~/.claude/skills/review',
          href: '/skills/review?agent=claude-code&source=skills-native',
        },
      ],
    })
  })

  it('names the kind and agent so a plugin or MCP entry is not mistaken for a skill', () => {
    const scan = scanOf([
      installation({
        kind: 'plugin',
        name: 'build-tools',
        resourcePath: '~/.claude/plugins/build-tools',
        status: 'broken',
        problem: {
          code: 'missing-manifest',
          severity: 'resource-broken',
          path: '~/.claude/plugins/build-tools/.claude-plugin/plugin.json',
          message: 'the plugin has no manifest',
        },
      }),
      installation({
        kind: 'mcp',
        name: 'linear',
        resourcePath: '~/.claude.json',
        status: 'drifted',
      }),
    ])

    const surface = deriveAttentionSurface(scan, adapters)
    expect(surface.kind).toBe('conditions')
    if (surface.kind !== 'conditions') return

    expect(surface.rows.map((row) => [row.name, row.kindLabel, row.status])).toEqual([
      ['build-tools', 'Plugin', 'broken'],
      ['linear', 'MCP server', 'drifted'],
    ])
    expect(surface.rows.map((row) => row.href)).toEqual([
      '/plugins/claude-code/build-tools?source=skills-native',
      '/mcp/linear?agent=claude-code&source=skills-native',
    ])
  })

  it('links a plugin to the bundle version the scan read, and omits it when the manifest has none', () => {
    const scan = scanOf([
      installation({
        kind: 'plugin',
        name: 'build-tools',
        resourcePath: '~/.claude/plugins/build-tools',
        status: 'broken',
      }),
    ])
    scan.resources = [
      {
        agentId: 'claude-code',
        kind: 'plugin',
        sourceId: 'skills-native',
        id: 'build-tools',
        name: 'build-tools',
        path: '~/.claude/plugins/build-tools',
        manifest: { name: 'build-tools', version: '1.2.0' },
      },
    ]

    const surface = deriveAttentionSurface(scan, adapters)
    expect(surface.kind).toBe('conditions')
    if (surface.kind !== 'conditions') return

    expect(surface.rows[0]?.href).toBe('/plugins/claude-code/build-tools/1.2.0?source=skills-native')
  })

  it('links a skill by its normalised name and the Installation, encoding both', () => {
    const scan = scanOf([
      installation({
        agentId: 'opencode',
        sourceId: 'skills-native',
        name: 'Deploy / Staging',
        resourcePath: '~/.config/opencode/skills/Deploy / Staging',
        status: 'drifted',
      }),
    ])

    const surface = deriveAttentionSurface(scan, adapters)
    expect(surface.kind).toBe('conditions')
    if (surface.kind !== 'conditions') return

    const row = surface.rows[0]
    expect(row?.href).toBe('/skills/deploy%20%2F%20staging?agent=opencode&source=skills-native')
  })

  it('only links to a route the table owns or a screen has been filed for', () => {
    const scan = scanOf([
      installation({ name: 'review', resourcePath: '~/.claude/skills/review', status: 'drifted' }),
      installation({ kind: 'mcp', name: 'linear', resourcePath: '~/.claude.json', status: 'drifted' }),
      installation({
        kind: 'plugin',
        name: 'build-tools',
        resourcePath: '~/.claude/plugins/build-tools',
        status: 'drifted',
      }),
    ])

    const surface = deriveAttentionSurface(scan, adapters)
    expect(surface.kind).toBe('conditions')
    if (surface.kind !== 'conditions') return

    expect(new Set(surface.rows.map((row) => row.kind))).toEqual(new Set(['skill', 'mcp', 'plugin']))
    for (const row of surface.rows) {
      const path = row.href.split('?')[0] ?? ''
      const isOwned = routePatterns.some((pattern) => matchesRoute(pattern, path))
      expect(isOwned, `${row.href} matches no route in renderer-host.md`).toBe(true)
    }
  })
})

describe('a failed rollback in the attention list', () => {
  const recovery = (overrides: Partial<RecoverySummary> = {}): RecoverySummary => ({
    journalId: 'jrn_unresolved',
    operation: 'install',
    action: 'unresolved',
    from: 'swapped',
    to: 'unresolved',
    backupId: 'bkp_kept',
    ...overrides,
  })

  it('needs attention before the first scan, with no Installation row invented', () => {
    expect(deriveAttentionSurface(null, adapters, [recovery()])).toEqual({
      kind: 'conditions',
      rows: [],
      recoveryRows: [
        {
          key: 'recovery\0jrn_unresolved',
          journalId: 'jrn_unresolved',
          operation: 'install',
          operationLabel: 'Install',
          backupId: 'bkp_kept',
        },
      ],
    })
  })

  it('does not make a rolled-back or committed write a condition', () => {
    const settled: RecoverySummary[] = [
      recovery({ action: 'failed', from: 'staged', to: 'failed', backupId: undefined }),
      recovery({
        journalId: 'jrn_committed',
        action: 'committed',
        from: 'verified',
        to: 'committed',
        backupId: undefined,
      }),
    ]

    expect(deriveAttentionSurface(null, adapters, settled)).toEqual({ kind: 'no-scan' })
    expect(deriveAttentionSurface(scanOf([]), adapters, settled)).toEqual({ kind: 'clear' })
  })

  it('keeps the recovery row beside the live Broken and Drifted conditions', () => {
    const scan = scanOf([installation({ status: 'drifted' })])

    const surface = deriveAttentionSurface(scan, adapters, [recovery()])
    expect(surface.kind).toBe('conditions')
    if (surface.kind !== 'conditions') return

    expect(surface.rows.map((row) => row.status)).toEqual(['drifted'])
    expect(surface.recoveryRows?.map((row) => row.journalId)).toEqual(['jrn_unresolved'])
  })

  it('names an unresolved recovery with no recorded backup without inventing one', () => {
    const surface = deriveAttentionSurface(null, adapters, [recovery({ backupId: undefined })])
    expect(surface.kind).toBe('conditions')
    if (surface.kind !== 'conditions') return

    expect(surface.recoveryRows?.[0]).not.toHaveProperty('backupId')
  })
})
