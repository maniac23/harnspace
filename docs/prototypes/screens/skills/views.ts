import type { AgentId } from '../../../../src/shared/agents'
import type { HomePath } from '../../../../src/shared/scan'
import type { WriteOperation, WriteStep } from '../../../../src/shared/write'

import { FOLDERS } from './fixtures'
import type { SkillsState } from './state'

/**
 * What each state says, in one table. A reviewer compares rows here the way the
 * states bar compares screens; spreading the same eleven states across a switch
 * per field is how two answers to one question drift apart.
 */

/** A source the scan could not read whole, named so the strip can say which one. */
export interface SourceWarningFact {
  readonly agentName: string
  readonly reason: 'unreadable' | 'partial'
}

/** The write sheet's two drawn phases; the preview and outcomes belong to #78. */
export interface SheetScenario {
  readonly operation: WriteOperation
  readonly phase: 'running' | 'failed'
  readonly resourceName: string
  readonly agentId: AgentId
  readonly targetPath: HomePath
  readonly failedStep?: WriteStep
  readonly backupId?: string
}

/** The list column's zero state: a reason, its folders, and one action. */
export interface EmptyListFact {
  readonly title: string
  readonly description: string
  readonly folders?: readonly HomePath[]
  readonly action: { readonly label: string; readonly to?: string }
}

export interface StateFacts {
  /** The sidebar footer's freshness of the numbers on screen. */
  readonly freshness: string
  readonly list: 'rows' | 'scanning' | 'no-scan' | 'nothing-found' | 'no-agents'
  /** `false` for a scan that produced no rows to list. */
  readonly hasInventory: boolean
  /** Names the last scan did not find, so a stale selection resolves to nothing. */
  readonly hiddenKeys?: readonly string[]
  readonly filter: string
  /** The route this scenario opens; the selection itself is the URL, not state. */
  readonly route: string | null
  readonly sheet: SheetScenario | null
  readonly warning?: SourceWarningFact
  readonly progressLabel?: string
  readonly emptyList?: EmptyListFact
  readonly canInstall: boolean
}

/** The page header's one primary action, opened before the folder picker is drawn. */
export const INSTALL_RUNNING: SheetScenario = {
  operation: 'install',
  phase: 'running',
  resourceName: 'terraform-plan',
  agentId: 'codex',
  targetPath: '~/.agents/skills/terraform-plan',
}

/** Canonical 8: code-review into Codex, stopped at the step that reads back. */
export const INSTALL_FAILED: SheetScenario = {
  operation: 'install',
  phase: 'failed',
  resourceName: 'code-review',
  agentId: 'codex',
  targetPath: '~/.agents/skills/code-review',
  failedStep: 'verify',
  backupId: 'bkp_20261117_1014',
}

const RESCAN = { label: 'Rescan' } as const

export const STATE_FACTS: Readonly<Record<SkillsState, StateFacts>> = {
  selected: {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'code-review',
    sheet: null,
    canInstall: true,
  },
  scanning: {
    freshness: 'Scanned 2 minutes ago',
    list: 'scanning',
    hasInventory: true,
    filter: '',
    route: 'code-review',
    sheet: null,
    progressLabel: 'Claude Code · skills-native',
    canInstall: true,
  },
  'no-scan': {
    freshness: 'No scan has finished yet',
    list: 'no-scan',
    hasInventory: false,
    filter: '',
    route: null,
    sheet: null,
    canInstall: true,
    emptyList: {
      title: 'No scan yet',
      description: 'Nothing has been read yet. The first scan fills this list in.',
      action: RESCAN,
    },
  },
  'nothing-found': {
    freshness: 'Scanned 2 minutes ago',
    list: 'nothing-found',
    hasInventory: false,
    filter: '',
    route: null,
    sheet: null,
    canInstall: true,
    emptyList: {
      title: 'No skills found',
      description: 'No skills were found in the skill folders the selected agents read on this Mac:',
      folders: FOLDERS,
      action: RESCAN,
    },
  },
  'no-agents': {
    freshness: 'No agents selected',
    list: 'no-agents',
    hasInventory: false,
    filter: '',
    route: null,
    sheet: null,
    canInstall: false,
    emptyList: {
      title: 'No agents are selected',
      description: 'Nothing is being read. Select at least one agent, and the next scan fills this list in.',
      action: { label: 'Settings → Agents', to: '/settings/agents' },
    },
  },
  'filter-empty': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: 'terraform',
    // The selected skill does not match, and keeps its pane: the filter hides
    // rows, it never clears the selection (`skills-ux.md`).
    route: 'code-review',
    sheet: null,
    canInstall: true,
  },
  unreadable: {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'code-review',
    sheet: null,
    warning: { agentName: 'Cursor', reason: 'unreadable' },
    canInstall: true,
  },
  broken: {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'release-notes',
    sheet: null,
    canInstall: true,
  },
  'write-failed': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'code-review',
    sheet: INSTALL_FAILED,
    canInstall: true,
  },
  'nothing-selected': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: null,
    sheet: null,
    canInstall: true,
  },
  'stale-selection': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    hiddenKeys: ['release-notes'],
    filter: '',
    route: 'release-notes',
    sheet: null,
    canInstall: true,
  },
  partial: {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'code-review',
    sheet: null,
    warning: { agentName: 'Copilot in VS Code', reason: 'partial' },
    canInstall: true,
  },
  'write-running': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'code-review',
    sheet: {
      operation: 'install',
      phase: 'running',
      resourceName: 'code-review',
      agentId: 'codex',
      targetPath: '~/.agents/skills/code-review',
    },
    canInstall: true,
  },
}
