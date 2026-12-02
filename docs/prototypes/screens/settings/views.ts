import type { AgentId } from '../../../../src/shared/agents'
import type { AgentAvailability } from '../../../../src/renderer/src/derive/agents'
import type { Theme } from '../../../../src/shared/ipc/state'
import type { HomePath } from '../../../../src/shared/scan'

import type { SettingsState } from './state'

/**
 * What each state says, in one table. A reviewer compares rows here the way the
 * states bar compares screens; spreading the same states across a switch per
 * field is how two answers to one question drift apart.
 *
 * The availability map is the scan's observation, not the selection: a
 * deselected agent keeps Available or Not available, exactly as the app does.
 * Selection is a separate filter and never rewrites it.
 */

export interface UsableBackupFact {
  readonly usable: true
  readonly id: string
  readonly operationLabel: string
  readonly resourceName: string
  readonly agentName: string
  readonly createdAtLabel: string
  readonly sizeLabel: string
  readonly fileCount: number
  readonly targetPath: HomePath
  readonly statusLabel: string
}

/** No manifest means no fields to show safely; the row says only that it cannot be read. */
export interface UnreadableBackupFact {
  readonly usable: false
  readonly id: string
}

export type BackupRowFact = UsableBackupFact | UnreadableBackupFact

export interface SourceWarningFact {
  readonly agentName: string
  readonly path: HomePath
}

export interface RestoreFailureFact {
  readonly resourceName: string
  readonly stepPath: HomePath
}

export type DiagnosticsResult = 'copied' | 'failed'

export interface SettingsStateFacts {
  /** The page header's sentence for this state. */
  readonly description: string
  /** The sidebar footer's freshness of the numbers on screen. */
  readonly freshness: string
  /** The app preference, separate from the review apparatus' palette toggle. */
  readonly theme: Theme
  readonly selection: readonly AgentId[]
  readonly availability: Readonly<Record<AgentId, AgentAvailability>>
  readonly degradedAgentIds?: readonly AgentId[]
  readonly scanning?: { readonly progress: string }
  /** The Rescan hint when the page has no completed scan to describe. */
  readonly rescanHint?: string
  readonly sourceWarning?: SourceWarningFact
  readonly restoreFailure?: RestoreFailureFact
  readonly backupsPruned?: number
  readonly diagnosticsResult?: DiagnosticsResult
  readonly backupRows: readonly BackupRowFact[]
}

const AVAILABLE: Readonly<Record<AgentId, AgentAvailability>> = {
  'claude-code': 'available',
  codex: 'available',
  opencode: 'available',
  cursor: 'available',
  'copilot-vscode': 'unavailable',
}

const ALL_AVAILABLE: Readonly<Record<AgentId, AgentAvailability>> = {
  ...AVAILABLE,
  'copilot-vscode': 'available',
}

const NONE_OBSERVED: Readonly<Record<AgentId, AgentAvailability>> = {
  'claude-code': 'unknown',
  codex: 'unknown',
  opencode: 'unknown',
  cursor: 'unknown',
  'copilot-vscode': 'unknown',
}

/** Every available agent starts selected; an unavailable one cannot be. */
const SELECTED: readonly AgentId[] = ['claude-code', 'codex', 'opencode', 'cursor']

const ORDINARY_BACKUPS: readonly UsableBackupFact[] = [
  {
    usable: true,
    id: 'backup-restore-deploy',
    operationLabel: 'Restore',
    resourceName: 'deploy',
    agentName: 'Claude Code',
    createdAtLabel: '23 Nov 2026, 09:41',
    sizeLabel: '14 KB',
    fileCount: 6,
    targetPath: '~/.claude/skills/deploy',
    statusLabel: 'Broken',
  },
  {
    usable: true,
    id: 'backup-remove-figma',
    operationLabel: 'Remove',
    resourceName: 'figma-to-code',
    agentName: 'Codex',
    createdAtLabel: '22 Nov 2026, 18:20',
    sizeLabel: '3 KB',
    fileCount: 2,
    targetPath: '~/.agents/skills/figma-to-code',
    statusLabel: 'Detected',
  },
  {
    usable: true,
    id: 'backup-install-code-review',
    operationLabel: 'Install',
    resourceName: 'code-review',
    agentName: 'Codex',
    createdAtLabel: '21 Nov 2026, 09:12',
    sizeLabel: '6 KB',
    fileCount: 4,
    targetPath: '~/.agents/skills/code-review',
    statusLabel: 'Not installed',
  },
]

const UNREADABLE_BACKUP: UnreadableBackupFact = { usable: false, id: 'unreadable-1' }

const SOURCE_WARNING: SourceWarningFact = { agentName: 'Cursor', path: '~/.cursor/skills' }

const RESTORE_FAILURE: RestoreFailureFact = {
  resourceName: 'deploy',
  stepPath: '~/.claude/skills/deploy/SKILL.md',
}

const ORDINARY: SettingsStateFacts = {
  description: 'Theme, the agents to scan, backups and the version, drawn as the form rows they are.',
  freshness: 'Scanned 2 minutes ago',
  theme: 'system',
  selection: SELECTED,
  availability: AVAILABLE,
  backupRows: ORDINARY_BACKUPS,
}

export const STATE_FACTS: Readonly<Record<SettingsState, SettingsStateFacts>> = {
  ordinary: ORDINARY,
  scanning: {
    ...ORDINARY,
    description: 'A scan is running; counts and statuses stay from the last completed scan until it finishes.',
    scanning: { progress: 'Cursor · ~/.cursor/skills' },
  },
  'no-scan': {
    ...ORDINARY,
    description:
      'No scan has finished yet. Settings still records selection, theme and backups; nothing here waits for the scan.',
    freshness: 'No scan has finished yet',
    availability: NONE_OBSERVED,
    rescanHint: 'No scan has finished yet, so there are no counts to show. Rescan starts the first one.',
  },
  'no-agents': {
    ...ORDINARY,
    description: 'No agents are selected, so nothing is read. The Agents section below is where that is fixed.',
    freshness: 'No agents selected',
    selection: [],
  },
  unreadable: {
    ...ORDINARY,
    description:
      'One skill source could not be read, so its count is unknown rather than zero. The agent that owns it stays selected.',
    degradedAgentIds: ['cursor'],
    sourceWarning: SOURCE_WARNING,
  },
  'write-failed': {
    ...ORDINARY,
    description:
      'A restore failed and left its installation Broken. The notice names the step that stopped; the backup is unchanged.',
    restoreFailure: RESTORE_FAILURE,
  },
  'empty-backups': {
    ...ORDINARY,
    description: 'No backup has been taken yet. The reason, not a blank region, fills the list.',
    backupRows: [],
  },
  pruned: {
    ...ORDINARY,
    description: 'Two older backups were pruned this session; the safety exemptions are named beside the count.',
    backupsPruned: 2,
  },
  'unreadable-backup': {
    ...ORDINARY,
    description: 'One backup’s manifest cannot be read. It is still listed, and says what can be done with it.',
    backupRows: [...ORDINARY_BACKUPS, UNREADABLE_BACKUP],
  },
  'read-only': {
    ...ORDINARY,
    description: 'Only the two read-only agents are selected. The section says why Harnspace cannot write their skills.',
    availability: ALL_AVAILABLE,
    selection: ['cursor', 'copilot-vscode'],
  },
  'diagnostics-copied': {
    ...ORDINARY,
    description: 'Diagnostics are on the clipboard. Nothing leaves this Mac.',
    diagnosticsResult: 'copied',
  },
  'diagnostics-failed': {
    ...ORDINARY,
    description: 'The clipboard write failed. The About section says so and offers the action again.',
    diagnosticsResult: 'failed',
  },
}
