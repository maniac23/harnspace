import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { AgentId } from '../../src/shared/agents'
import type { AgentAvailability, AppState } from '../../src/shared/ipc/state'
import type { AgentObservation, Installation, ParsedResource, ScanResult } from '../../src/shared/scan'

/**
 * One Installation row for tests that need a scan's shape without a fixture
 * home. Defaults describe the ordinary case; each test names the field it cares
 * about rather than restating the rest.
 */
export const installation = (overrides: Partial<Installation> = {}): Installation => ({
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

/** The three writable agents the renderer view tests mount. */
export const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor]

export const observation = (agentId: AgentObservation['agentId']): AgentObservation => ({
  agentId,
  available: true,
  kinds: { skill: 'ok', plugin: 'empty', mcp: 'empty' },
  counts: { skill: 0, plugin: 0, mcp: 0 },
})

export const resource = (overrides: Partial<ParsedResource> = {}): ParsedResource => ({
  agentId: 'claude-code',
  kind: 'skill',
  sourceId: 'skills-native',
  id: 'deploy',
  name: 'deploy',
  description: 'Ship a release.',
  path: '~/.claude/skills/deploy',
  files: [{ path: '~/.claude/skills/deploy/SKILL.md', size: 320 }],
  frontmatter: { name: 'deploy', description: 'Ship a release.' },
  ...overrides,
})

/** A completed scan with every writable agent observed and no resources. */
export const scanOf = (overrides: Partial<ScanResult> = {}): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-21T10:00:00.000Z',
  completedAt: '2026-11-21T10:00:01.000Z',
  agents: [observation('claude-code'), observation('codex'), observation('opencode')],
  resources: [],
  installations: [],
  problems: [],
  counters: {
    filesRead: 0,
    sourcesRead: 3,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: 0,
    shadowed: 0,
  },
  ...overrides,
})

/**
 * The live probe's facts for a fixture scan. A fixture that gives an agent no
 * observation also gives it no availability fact, which keeps `Not scanned yet`
 * distinct from a known absence.
 */
export const availabilityOf = (scan: ScanResult | null): AgentAvailability[] =>
  (scan?.agents ?? []).map((agent) => ({ agentId: agent.agentId, isAvailable: agent.available }))

/** The pushed state a view test seeds, with every agent selected by default. */
export const appState = (
  scan: ScanResult | null,
  agentSelection: AgentId[] = ['claude-code', 'codex', 'opencode'],
): AppState => ({
  revision: 1,
  appVersion: '0.0.0',
  setupCompleted: true,
  settings: { theme: 'system', agentSelection },
  availability: availabilityOf(scan),
  adapters,
  scan,
  lastScanOutcome: scan === null ? null : { kind: 'ok', generation: scan.generation },
  backups: [],
  backupsPruned: 0,
  recoveries: [],
})
