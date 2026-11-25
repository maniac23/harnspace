import type { AgentId } from '../../../../src/shared/agents'
import type { HomePath, KindState } from '../../../../src/shared/scan'

import { PLUGIN_FOLDERS } from './fixtures'
import type { PluginsState } from './state'

/**
 * What each state says, in one table. A reviewer compares rows here the way the
 * states bar compares screens; spreading the same states across a switch per
 * field is how two answers to one question drift apart.
 */

/** The copy a degraded plugin source adds above its group. */
export interface SourceWarningFact {
  readonly title: string
  readonly sentence: string
  readonly tone: 'broken' | 'drifted'
}

export const sourceWarning = (agentName: string, state: KindState): SourceWarningFact | null => {
  if (state === 'unreadable') {
    return {
      title: 'Unreadable.',
      sentence: `${agentName}’s plugin folder could not be read, so this agent’s plugins are unknown, not none.`,
      tone: 'broken',
    }
  }
  if (state === 'partial') {
    return {
      title: 'Partly read.',
      sentence: `Only part of ${agentName}’s plugin folder was read, so this list may be missing bundles.`,
      tone: 'drifted',
    }
  }
  return null
}

/** A zero state under the page header; the header never disappears. */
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
  /** The row keys this scan produced; every other fixture is not on disk in this state. */
  readonly rowKeys: readonly string[]
  /** A degraded source by agent; every other group is read whole. */
  readonly sourceStates?: Partial<Record<AgentId, KindState>>
  readonly scanning?: true
  readonly progressLabel?: string
  readonly empty?: EmptyFact
}

const RESCAN = { label: 'Rescan' } as const

const ORDINARY = ['superpowers', 'noop', 'vercel', 'linear', 'notifier.ts', 'playwright'] as const
const WITH_BROKEN = [...ORDINARY, 'store'] as const
const WITH_SHADOWED = [...ORDINARY, 'linear-preview'] as const

export const STATE_FACTS: Readonly<Record<PluginsState, PluginStateFacts>> = {
  'all-plugins': {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
  },
  scanning: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    scanning: true,
    progressLabel: 'Codex · cached plugins',
  },
  'no-scan': {
    freshness: 'No scan has finished yet',
    mode: 'empty',
    rowKeys: [],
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
    empty: {
      title: 'No agents are selected',
      description: 'Nothing was read. Select at least one agent, and the next scan fills this list in.',
      action: { label: 'Settings → Agents', to: '/settings/agents' },
    },
  },
  unreadable: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    sourceStates: { cursor: 'unreadable' },
  },
  broken: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: WITH_BROKEN,
  },
  partial: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: ORDINARY,
    sourceStates: { codex: 'partial' },
  },
  shadowed: {
    freshness: 'Scanned 2 minutes ago',
    mode: 'list',
    rowKeys: WITH_SHADOWED,
  },
  'none-available': {
    freshness: 'Scanned 2 minutes ago',
    mode: 'empty',
    rowKeys: [],
    empty: {
      title: 'No plugin folder was read',
      description: 'None of the selected agents are available on this Mac. Launch one once, then rescan.',
      action: RESCAN,
    },
  },
}
