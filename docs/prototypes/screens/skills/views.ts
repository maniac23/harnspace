import type { AgentId } from '../../../../src/shared/agents'
import type { HomePath } from '../../../../src/shared/scan'
import type {
  ConflictCode,
  InstallationStatusOrAbsent,
  WarningCode,
  WriteOperation,
  WriteStep,
} from '../../../../src/shared/write'

import { FOLDERS, removePathsFor } from './fixtures'
import type { SkillsState } from './state'

/**
 * What each state says, in one table. A reviewer compares rows here the way the
 * states bar compares screens; spreading the same states across a switch per
 * field is how two answers to one question drift apart.
 */

/** A source the scan could not read whole, named so the strip can say which one. */
export interface SourceWarningFact {
  readonly agentName: string
  readonly reason: 'unreadable' | 'partial'
}

/**
 * The write sheet, as the prototype draws it: the preview a user reads, the
 * journal's own steps while it runs, the failure that names its step, and the
 * outcome. Restore is not here — its sheet belongs to `Settings → Backups`.
 */
export interface SheetScenario {
  readonly operation: WriteOperation
  readonly phase: 'preview' | 'running' | 'failed' | 'committed'
  readonly resourceName: string
  readonly agentId: AgentId
  readonly targetPath: HomePath
  /** Install preview and committed: the count and size the decision needs. */
  readonly fileCount?: number
  readonly totalBytes?: number
  /** Install preview: the target's state as of the last scan. */
  readonly targetStatus?: InstallationStatusOrAbsent
  /** Both previews: every other agent that reads the folder. */
  readonly otherReaders?: readonly AgentId[]
  /** A blocked preview carries reasons and no execute button. */
  readonly conflicts?: readonly ConflictCode[]
  readonly warnings?: readonly WarningCode[]
  /** Remove preview and committed: the whole path list, before the sheet's cap. */
  readonly removePaths?: readonly HomePath[]
  /** Remove preview: the managed origin, present only when Harnspace wrote the files. */
  readonly origin?: HomePath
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
  /** The agent popover the list header's `Install skill…` opens. */
  readonly installTargets?: boolean
  readonly warning?: SourceWarningFact
  readonly progressLabel?: string
  readonly emptyList?: EmptyListFact
  readonly canInstall: boolean
}

/** A new skill whose folder picker the prototype skips; the header install flow previews this. */
export const NEW_SKILL = {
  name: 'terraform-plan',
  folder: 'terraform-plan',
  fileCount: 4,
  totalBytes: 6144,
} as const

/** From the detail header's `⋯`: code-review into Codex, the one writable agent without it. */
export const INSTALL_PREVIEW: SheetScenario = {
  operation: 'install',
  phase: 'preview',
  resourceName: 'code-review',
  agentId: 'codex',
  targetPath: '~/.agents/skills/code-review',
  fileCount: 5,
  totalBytes: 5120,
  targetStatus: 'absent',
  otherReaders: ['opencode', 'cursor', 'copilot-vscode'],
}

/** A stale preview: another write took the name after the plan was built. */
export const INSTALL_BLOCKED: SheetScenario = {
  operation: 'install',
  phase: 'preview',
  resourceName: 'deploy',
  agentId: 'codex',
  targetPath: '~/.agents/skills/deploy',
  targetStatus: 'managed',
  otherReaders: ['opencode', 'cursor', 'copilot-vscode'],
  conflicts: ['target-exists'],
}

export const INSTALL_RUNNING: SheetScenario = {
  operation: 'install',
  phase: 'running',
  resourceName: 'code-review',
  agentId: 'codex',
  targetPath: '~/.agents/skills/code-review',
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

export const INSTALL_COMMITTED: SheetScenario = {
  operation: 'install',
  phase: 'committed',
  resourceName: 'code-review',
  agentId: 'codex',
  targetPath: '~/.agents/skills/code-review',
  fileCount: 5,
  totalBytes: 5120,
  otherReaders: ['opencode', 'cursor', 'copilot-vscode'],
}

/** figma-to-code's 240 paths draw the cap: 200 listed, then `and 40 more`. */
const FIGMA_PATHS = removePathsFor(240, '~/.agents/skills/figma-to-code')

export const REMOVE_PREVIEW: SheetScenario = {
  operation: 'remove',
  phase: 'preview',
  resourceName: 'figma-to-code',
  agentId: 'codex',
  targetPath: '~/.agents/skills/figma-to-code',
  removePaths: FIGMA_PATHS,
  origin: '~/Developer/skills/figma-to-code',
  otherReaders: ['opencode', 'cursor', 'copilot-vscode'],
}

export const REMOVE_RUNNING: SheetScenario = {
  operation: 'remove',
  phase: 'running',
  resourceName: 'figma-to-code',
  agentId: 'codex',
  targetPath: '~/.agents/skills/figma-to-code',
}

export const REMOVE_FAILED: SheetScenario = {
  operation: 'remove',
  phase: 'failed',
  resourceName: 'figma-to-code',
  agentId: 'codex',
  targetPath: '~/.agents/skills/figma-to-code',
  failedStep: 'swap',
  backupId: 'bkp_20261117_1031',
}

export const REMOVE_COMMITTED: SheetScenario = {
  operation: 'remove',
  phase: 'committed',
  resourceName: 'figma-to-code',
  agentId: 'codex',
  targetPath: '~/.agents/skills/figma-to-code',
  removePaths: FIGMA_PATHS,
}

const RESCAN = { label: 'Rescan' } as const

/** The ordinary screen, and the base the palette surface sits over. */
const SELECTED_FACTS: StateFacts = {
  freshness: 'Scanned 2 minutes ago',
  list: 'rows',
  hasInventory: true,
  filter: '',
  route: 'changelog',
  sheet: null,
  canInstall: true,
}

export const STATE_FACTS: Readonly<Record<SkillsState, StateFacts>> = {
  selected: SELECTED_FACTS,
  palette: SELECTED_FACTS,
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
  'install-targets': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'changelog',
    sheet: null,
    installTargets: true,
    canInstall: true,
  },
  'install-preview': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'code-review',
    sheet: INSTALL_PREVIEW,
    canInstall: true,
  },
  'install-blocked': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'deploy',
    sheet: INSTALL_BLOCKED,
    canInstall: true,
  },
  'install-running': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'code-review',
    sheet: INSTALL_RUNNING,
    canInstall: true,
  },
  'install-complete': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'code-review',
    sheet: INSTALL_COMMITTED,
    canInstall: true,
  },
  'remove-preview': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'figma-to-code',
    sheet: REMOVE_PREVIEW,
    canInstall: true,
  },
  'remove-running': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'figma-to-code',
    sheet: REMOVE_RUNNING,
    canInstall: true,
  },
  'remove-failed': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'figma-to-code',
    sheet: REMOVE_FAILED,
    canInstall: true,
  },
  'remove-complete': {
    freshness: 'Scanned 2 minutes ago',
    list: 'rows',
    hasInventory: true,
    filter: '',
    route: 'figma-to-code',
    sheet: REMOVE_COMMITTED,
    canInstall: true,
  },
}
