import type { AgentId } from '../../../../src/shared/agents'
import type { Theme } from '../../../../src/shared/ipc/state'
import type { HomePath, ResourceKind } from '../../../../src/shared/scan'
import type { SetupStep } from '@/derive/setup'

import { ORDINARY_SELECTION } from './fixtures'
import type { SetupState } from './state'

/**
 * What each state says, in one table. A reviewer compares rows here the way the
 * states bar compares screens; spreading the same states across a switch per
 * field is how two answers to one question drift apart.
 *
 * The step is part of the facts because a state is a screen, not a phase: the
 * states bar selects `no-agents` and lands on step 2 with the same selection
 * and the same blocking sentence the ordinary run has.
 */

export type SetupCounts = Readonly<Record<ResourceKind, number | null>>

export type ScanPhase = 'idle' | 'scanning' | 'cancelled' | 'failed' | 'finished'

/** A source the scan could not read whole, named with the kind it made unknown. */
export interface SetupDegradation {
  readonly agentId: AgentId
  readonly kind: ResourceKind
  readonly path: HomePath
}

/** One Broken installation the scan counted, with the sentence that explains it. */
export interface SetupBroken {
  readonly agentId: AgentId
  readonly kind: ResourceKind
  readonly name: string
  readonly note: string
}

export type AgentScanStatus = 'read' | 'reading' | 'waiting'

/** Per-agent progress, so the running scan says who is being read, not only where. */
export interface AgentScanProgress {
  readonly agentId: AgentId
  readonly status: AgentScanStatus
}

export interface ScanFacts {
  readonly phase: ScanPhase
  /** `null` is unknown, not zero: no completed scan observed this kind. */
  readonly counts: SetupCounts
  readonly agentProgress?: readonly AgentScanProgress[]
  readonly error?: string
  readonly degradation?: SetupDegradation
  readonly broken?: SetupBroken
}

/** One agent already read, the next being read, the rest waiting. */
export const scanProgressFor = (selection: readonly AgentId[]): readonly AgentScanProgress[] => {
  const readingIndex = selection.length > 1 ? 1 : 0

  return selection.map((agentId, index) => ({
    agentId,
    status: index < readingIndex ? 'read' : index === readingIndex ? 'reading' : 'waiting',
  }))
}

export interface SetupStateFacts {
  readonly step: SetupStep
  readonly selection: readonly AgentId[]
  readonly theme: Theme
  readonly scan: ScanFacts
}

/** The reason each step exists, under the page header. */
export const STEP_REASONS: Readonly<Record<SetupStep, string>> = {
  1: 'Read what will be read, before anything is read. This step lists every folder and the one log Agent Hub keeps.',
  2: 'Choose which agents are read. A deselected agent is never read and contributes nothing to any count.',
  3: 'Choose how Agent Hub looks. The choice is recorded with the completion flag and remembered.',
  4: 'Read the selected folders once so the Dashboard has real counts. It reads files and writes nothing.',
}

export const LAST_COUNTS: SetupCounts = { skill: 43, plugin: 8, mcp: 11 }

const NO_COUNTS: SetupCounts = { skill: null, plugin: null, mcp: null }

const ZERO_COUNTS: SetupCounts = { skill: 0, plugin: 0, mcp: 0 }

const ordinary = (step: SetupStep, scan: ScanFacts): SetupStateFacts => ({
  step,
  selection: ORDINARY_SELECTION,
  theme: 'system',
  scan,
})

export const STATE_FACTS: Readonly<Record<SetupState, SetupStateFacts>> = {
  scanning: ordinary(4, {
    phase: 'scanning',
    counts: NO_COUNTS,
    agentProgress: scanProgressFor(ORDINARY_SELECTION),
  }),
  'no-scan': ordinary(4, { phase: 'idle', counts: NO_COUNTS }),
  'nothing-found': ordinary(4, { phase: 'finished', counts: ZERO_COUNTS }),
  'no-agents': {
    step: 2,
    selection: [],
    theme: 'system',
    scan: { phase: 'idle', counts: NO_COUNTS },
  },
  unreadable: ordinary(4, {
    phase: 'finished',
    counts: { skill: 43, plugin: null, mcp: 11 },
    degradation: { agentId: 'claude-code', kind: 'plugin', path: '~/.claude/plugins' },
  }),
  broken: ordinary(4, {
    phase: 'finished',
    counts: LAST_COUNTS,
    broken: {
      agentId: 'claude-code',
      kind: 'skill',
      name: 'release-notes',
      note: 'Its SKILL.md has no description, so the scan cannot read it. It is counted as Broken; the other 42 skills were read.',
    },
  }),
  disclosure: ordinary(1, { phase: 'idle', counts: NO_COUNTS }),
  agents: ordinary(2, { phase: 'idle', counts: NO_COUNTS }),
  theme: ordinary(3, { phase: 'idle', counts: NO_COUNTS }),
  'scan-finished': ordinary(4, { phase: 'finished', counts: LAST_COUNTS }),
  'scan-failed': {
    step: 4,
    selection: ['claude-code', 'opencode', 'cursor'],
    theme: 'dark',
    scan: {
      phase: 'failed',
      counts: LAST_COUNTS,
      error: 'The scan stopped after reading 31 of 62 folders. The last completed scan is still shown.',
    },
  },
  'scan-cancelled': ordinary(4, { phase: 'cancelled', counts: LAST_COUNTS }),
  'zero-agents': {
    step: 2,
    selection: [],
    theme: 'system',
    scan: { phase: 'idle', counts: NO_COUNTS },
  },
  're-entry': ordinary(1, { phase: 'idle', counts: NO_COUNTS }),
}
