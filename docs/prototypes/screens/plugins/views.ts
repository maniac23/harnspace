import type { AgentId } from '../../../../src/shared/agents'
import type { HomePath } from '../../../../src/shared/scan'

import { AGENT_NAMES, PLUGIN_FOLDERS } from './fixtures'
import type { PluginsState } from './state'

/**
 * What each state says, in one table. A reviewer compares rows here the way the
 * states bar compares screens; spreading the same states across a switch per
 * field is how two answers to one question drift apart.
 */

/** The route a state selects; the selection itself is the URL, not state. */
export interface PluginRoute {
  readonly agentId: AgentId
  readonly name: string
  readonly version?: string
}

/** A source the scan could not read whole, named so the strip can say which one. */
export interface SourceWarningFact {
  readonly agentId: AgentId
  readonly agentName: string
  readonly reason: 'unreadable' | 'partial'
}

/** A zero state under the list header; the header never disappears. */
export interface EmptyFact {
  readonly title: string
  readonly description: string
  readonly folders?: readonly HomePath[]
  readonly action: { readonly label: string; readonly to?: string }
}

export interface PluginStateFacts {
  /** The sidebar footer's freshness of the numbers on screen. */
  readonly freshness: string
  readonly mode: 'list' | 'empty'
  /** The fixture keys this scan produced; every other fixture is not on disk in this state. */
  readonly rowKeys: readonly string[]
  /** The route this scenario opens; `null` is the placeholder. */
  readonly route: PluginRoute | null
  /** The search the state starts with; the field owns it after that. */
  readonly filter: string
  /** The agent chip the state starts with; `all` is the default. */
  readonly facet: AgentId | 'all'
  readonly sourceWarning?: SourceWarningFact
  readonly scanning?: true
  readonly progressLabel?: string
  readonly empty?: EmptyFact
}

const RESCAN = { label: 'Rescan' } as const

const ORDINARY = [
  'superpowers',
  'noop',
  'vercel',
  'linear',
  'notifier.ts',
  'playwright',
  'engineering-handbook',
] as const
const WITH_BROKEN = [...ORDINARY, 'store'] as const
const WITH_SHADOWED = [...ORDINARY, 'linear-preview'] as const

const SUPER_POWERS: PluginRoute = { agentId: 'claude-code', name: 'superpowers', version: '4.2.1' }

export const STATE_FACTS: Readonly<Record<PluginsState, PluginStateFacts>> = {
  selected: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    route: SUPER_POWERS,
    filter: '',
    facet: 'all',
  },
  scanning: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    route: SUPER_POWERS,
    filter: '',
    facet: 'all',
    scanning: true,
    progressLabel: 'Codex · cached plugins',
  },
  'no-scan': {
    freshness: 'No scan has finished yet',
    mode: 'empty',
    rowKeys: [],
    route: null,
    filter: '',
    facet: 'all',
    empty: {
      title: 'No scan yet',
      description: 'Nothing has been read yet. The first scan fills this list in.',
      action: RESCAN,
    },
  },
  'nothing-found': {
    freshness: 'Scanned 2 minutes ago',
    mode: 'empty',
    rowKeys: [],
    route: null,
    filter: '',
    facet: 'all',
    empty: {
      title: 'No plugins found',
      description: 'No plugin bundles were found in the plugin folders the selected agents read on this Mac:',
      folders: PLUGIN_FOLDERS,
      action: RESCAN,
    },
  },
  'no-agents': {
    freshness: 'No agents selected',
    mode: 'empty',
    rowKeys: [],
    route: null,
    filter: '',
    facet: 'all',
    empty: {
      title: 'No agents are selected',
      description: 'Nothing was read. Select at least one agent, and the next scan fills this list in.',
      action: { label: 'Settings → Agents', to: '/settings/agents' },
    },
  },
  'filter-empty': {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    // The selected plugin does not match, and keeps its pane: the filter hides
    // rows, it never clears the selection.
    route: SUPER_POWERS,
    filter: 'terraform',
    facet: 'all',
  },
  unreadable: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    route: SUPER_POWERS,
    filter: '',
    facet: 'all',
    sourceWarning: { agentId: 'cursor', agentName: AGENT_NAMES.cursor, reason: 'unreadable' },
  },
  broken: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: WITH_BROKEN,
    route: { agentId: 'claude-code', name: 'store' },
    filter: '',
    facet: 'all',
  },
  'nothing-selected': {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    route: null,
    filter: '',
    facet: 'all',
  },
  'stale-selection': {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    route: { agentId: 'claude-code', name: 'retired' },
    filter: '',
    facet: 'all',
  },
  'empty-selected': {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    route: { agentId: 'claude-code', name: 'noop', version: '0.1.0' },
    filter: '',
    facet: 'all',
  },
  'summary-detail': {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    route: { agentId: 'opencode', name: 'notifier.ts' },
    filter: '',
    facet: 'all',
  },
  'long-description': {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    route: { agentId: 'cursor', name: 'engineering-handbook', version: '1.0.0' },
    filter: '',
    facet: 'all',
  },
  partial: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    route: SUPER_POWERS,
    filter: '',
    facet: 'all',
    sourceWarning: { agentId: 'codex', agentName: AGENT_NAMES.codex, reason: 'partial' },
  },
  shadowed: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: WITH_SHADOWED,
    route: { agentId: 'codex', name: 'linear', version: '1.5.0-beta.1' },
    filter: '',
    facet: 'all',
  },
  'none-available': {
    freshness: 'Scanned 2 minutes ago',
    mode: 'empty',
    rowKeys: [],
    route: null,
    filter: '',
    facet: 'all',
    empty: {
      title: 'No plugin folder was read',
      description: 'None of the selected agents are available on this Mac. Launch one once, then rescan.',
      action: RESCAN,
    },
  },
}
