import { AGENT_IDS } from '../../../../src/shared/agents'
import type { AgentId } from '../../../../src/shared/agents'
import type { AgentAvailability } from '../../../../src/renderer/src/derive/agents'
import type { HomePath, ResourceKind } from '../../../../src/shared/scan'

import { AGENT_ROOTS } from './fixtures'
import type { AgentsState } from './state'

/**
 * What each state says, in one table. A reviewer compares rows here the way the
 * states bar compares screens; spreading the same states across a switch per
 * field is how two answers to one question drift apart.
 *
 * Availability and counts travel together because they come from the same
 * observation: an agent the scan has not seen has `unknown` availability and
 * `null` counts, never zero. Selection is separate and never rewrites either.
 */

export type AvailabilityFact = AgentAvailability

export type KindCounts = Readonly<Record<ResourceKind, number | null>>

export interface ObservationFact {
  readonly availability: AvailabilityFact
  /** `null` is unknown, not zero: no completed scan observed this agent. */
  readonly counts: KindCounts
}

/** A kind's source the scan could not read whole. */
export interface DegradationFact {
  readonly agentId: AgentId
  readonly kind: ResourceKind
  readonly state: 'unreadable' | 'partial'
  readonly sourceId: string
  readonly path: HomePath
}

/** One Broken installation the card counts, with the sentence that explains it. */
export interface BrokenFact {
  readonly agentId: AgentId
  readonly kind: ResourceKind
  readonly count: number
  readonly note: string
}

/** A zero state above the cards; the cards never disappear. */
export interface EmptyFact {
  readonly title: string
  readonly description: string
  readonly folders?: readonly HomePath[]
  readonly action: { readonly label: string; readonly to?: string }
}

export interface AgentsStateFacts {
  /** The sidebar footer's freshness of the numbers on screen. */
  readonly freshness: string
  readonly description: string
  /** Who is selected; everyone else reads `Not selected` and keeps their counts. */
  readonly selection: readonly AgentId[]
  readonly observations: Readonly<Record<AgentId, ObservationFact>>
  readonly scanning?: { readonly progress: string }
  readonly degradations?: readonly DegradationFact[]
  readonly broken?: readonly BrokenFact[]
  readonly empty?: EmptyFact
}

const kindCounts = (skill: number | null, plugin: number | null, mcp: number | null): KindCounts => ({
  skill,
  plugin,
  mcp,
})

const observed = (skill: number, plugin: number, mcp: number): ObservationFact => ({
  availability: 'available',
  counts: kindCounts(skill, plugin, mcp),
})

const absent = (): ObservationFact => ({ availability: 'unavailable', counts: kindCounts(0, 0, 0) })

const unknown = (): ObservationFact => ({ availability: 'unknown', counts: kindCounts(null, null, null) })

const RESCAN = { label: 'Rescan' } as const

/** The ordinary scan: three available, Cursor never observed, Copilot not installed. */
const OBSERVED: Readonly<Record<AgentId, ObservationFact>> = {
  'claude-code': observed(7, 2, 3),
  codex: observed(2, 4, 1),
  opencode: observed(4, 1, 2),
  cursor: unknown(),
  'copilot-vscode': absent(),
}

const NONE_FOUND: Readonly<Record<AgentId, ObservationFact>> = {
  'claude-code': absent(),
  codex: absent(),
  opencode: absent(),
  cursor: absent(),
  'copilot-vscode': absent(),
}

const NO_SCAN: Readonly<Record<AgentId, ObservationFact>> = {
  'claude-code': unknown(),
  codex: unknown(),
  opencode: unknown(),
  cursor: unknown(),
  'copilot-vscode': unknown(),
}

const AWAITING: Readonly<Record<AgentId, ObservationFact>> = {
  'claude-code': unknown(),
  codex: unknown(),
  opencode: unknown(),
  cursor: unknown(),
  'copilot-vscode': unknown(),
}

const READ_ONLY: Readonly<Record<AgentId, ObservationFact>> = {
  ...OBSERVED,
  cursor: observed(4, 1, 2),
  'copilot-vscode': observed(3, 2, 1),
}

const COMPAT: Readonly<Record<AgentId, ObservationFact>> = {
  ...OBSERVED,
  opencode: observed(6, 1, 2),
  cursor: observed(2, 1, 1),
  'copilot-vscode': observed(3, 2, 1),
}

export const STATE_FACTS: Readonly<Record<AgentsState, AgentsStateFacts>> = {
  ordinary: {
    freshness: 'Scanned 2 minutes ago',
    description:
      'Five agents in registry order. Cursor was selected after the last scan, so it is Not scanned yet. Availability is what the last scan observed; capability is what Agent Hub may read or write.',
    selection: AGENT_IDS,
    observations: OBSERVED,
  },
  scanning: {
    freshness: 'Scanned 2 minutes ago',
    description: 'A scan is running; availability and counts update when it finishes.',
    selection: AGENT_IDS,
    observations: OBSERVED,
    scanning: { progress: 'Cursor · ~/.cursor/skills' },
  },
  'no-scan': {
    freshness: 'No scan has finished yet',
    description: 'The paths come from the app itself. Availability and counts arrive with the first scan.',
    selection: AGENT_IDS,
    observations: NO_SCAN,
    empty: {
      title: 'No scan has finished yet',
      description:
        'The paths below come from the app itself, but availability and counts arrive with the first scan. Nothing has been read from them.',
      action: RESCAN,
    },
  },
  'nothing-found': {
    freshness: 'Scanned 2 minutes ago',
    description: 'The scan finished and found none of the selected agents at their usual folders on this Mac.',
    selection: AGENT_IDS,
    observations: NONE_FOUND,
    empty: {
      title: 'None of the selected agents were found',
      description:
        'Agent Hub looked for all five agents at their usual user-level folders on this Mac. Launch one once, then rescan; the paths below are where it will look.',
      folders: AGENT_ROOTS,
      action: RESCAN,
    },
  },
  'no-agents': {
    freshness: 'No agents selected',
    description: 'No agents are selected, so nothing is being read. Choose agents in Settings → Agents.',
    selection: [],
    observations: OBSERVED,
    empty: {
      title: 'No agents are selected',
      description:
        'Agent Hub reads only the agents you select. With none selected nothing is read; the cards keep the last scan’s counts and say Not selected.',
      action: { label: 'Settings → Agents', to: '/settings/agents' },
    },
  },
  unreadable: {
    freshness: 'Scanned 2 minutes ago',
    description: 'One source could not be read, so that kind is unknown — never empty.',
    selection: AGENT_IDS,
    observations: {
      ...OBSERVED,
      cursor: observed(2, 1, 1),
    },
    degradations: [
      { agentId: 'cursor', kind: 'skill', state: 'unreadable', sourceId: 'skills-native', path: '~/.cursor/skills' },
    ],
  },
  broken: {
    freshness: 'Scanned 2 minutes ago',
    description: 'One installation is Broken: the scan can see it but cannot read it.',
    selection: AGENT_IDS,
    observations: OBSERVED,
    broken: [
      {
        agentId: 'claude-code',
        kind: 'skill',
        count: 1,
        note: 'store has no readable SKILL.md; the other six were read.',
      },
    ],
  },
  'not-selected': {
    freshness: 'Scanned 2 minutes ago',
    description:
      'Codex and Cursor are not selected. A deselected agent keeps the last scan’s counts and says Not selected.',
    selection: ['claude-code', 'opencode', 'copilot-vscode'],
    observations: OBSERVED,
  },
  'awaiting-scan': {
    freshness: 'Scanned 2 minutes ago',
    description:
      'The selected agents were chosen after the last scan finished two minutes ago, so they have not been read yet. Their availability is unknown, not unavailable.',
    selection: AGENT_IDS,
    observations: AWAITING,
    empty: {
      title: 'Waiting for the next scan',
      description:
        'The selected agents have not been observed yet. Until a scan reads them their availability is unknown — not unavailable — and the paths below are where it will look.',
      action: RESCAN,
    },
  },
  partial: {
    freshness: 'Scanned 2 minutes ago',
    description: 'One source was only partly read, so its count may be missing resources.',
    selection: AGENT_IDS,
    observations: {
      ...OBSERVED,
      codex: observed(2, 3, 1),
    },
    degradations: [
      { agentId: 'codex', kind: 'plugin', state: 'partial', sourceId: 'plugins-root', path: '~/.codex/plugins/cache' },
    ],
  },
  'read-only': {
    freshness: 'Scanned 2 minutes ago',
    description:
      'Every plugin and MCP source is read-only; Cursor and Copilot also read skills without writing them.',
    selection: AGENT_IDS,
    observations: READ_ONLY,
  },
  'compat-sources': {
    freshness: 'Scanned 2 minutes ago',
    description:
      'OpenCode, Cursor and Copilot read the same two compatibility folders; each card lists them beside its own.',
    selection: AGENT_IDS,
    observations: COMPAT,
  },
}
