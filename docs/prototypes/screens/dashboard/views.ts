import { Bot, FolderSearch, FolderX, RefreshCw } from '@lucide/vue'
import type { Component } from 'vue'

import type { AttentionRow, AttentionSurface } from '@/derive/attention'
import type { ResourceKind } from '../../../../src/shared/scan'

import { ATTENTION_ROWS, AVAILABLE, FOLDERS, HEAVY_ROWS, SELECTED } from './fixtures'
import type { DashboardState } from './state'

/**
 * What each state says, in one table. A reviewer compares rows here the way the
 * states bar compares screens; spreading the same eleven states across a switch
 * per field is how two answers to one question drift apart.
 */

export interface ZeroPanel {
  readonly icon: Component
  readonly title: string
  readonly description: string
  readonly folders: readonly string[]
  readonly action: { readonly label: string; readonly to?: string }
}

export interface Degradation {
  readonly title: string
  readonly description: string
  readonly path: string
}

interface StateFacts {
  /** The sidebar footer's line: freshness of the numbers on screen. */
  readonly freshness: string
  readonly description: string
  readonly isScanning: boolean
  readonly isFailedScan: boolean
  /** `last-scan` keeps the previous counts; `none` is a true zero. */
  readonly counts: 'last-scan' | 'none'
  readonly available: number
  readonly captions: Readonly<Record<ResourceKind, string>>
  readonly agentsCaption: string
  readonly attention: AttentionSurface
  readonly degradation?: Degradation
  readonly zeroPanel?: ZeroPanel
}

const NORMAL_DESCRIPTION = 'Every skill, plugin and MCP entry Agent Hub can see, counted across the agents you selected.'

const ACROSS_SELECTED: Readonly<Record<ResourceKind, string>> = {
  skill: `across ${SELECTED} selected agents`,
  plugin: `across ${SELECTED} selected agents`,
  mcp: `across ${SELECTED} selected agents`,
}

const NO_SCAN_CAPTIONS: Readonly<Record<ResourceKind, string>> = {
  skill: 'no scan has finished',
  plugin: 'no scan has finished',
  mcp: 'no scan has finished',
}

const NO_AGENTS_CAPTIONS: Readonly<Record<ResourceKind, string>> = {
  skill: 'no agents selected',
  plugin: 'no agents selected',
  mcp: 'no agents selected',
}

const LAST_SCAN_CAPTIONS: Readonly<Record<ResourceKind, string>> = {
  skill: 'from the last scan',
  plugin: 'from the last scan',
  mcp: 'from the last scan',
}

const NONE_FOUND_CAPTIONS: Readonly<Record<ResourceKind, string>> = {
  skill: 'none of the selected agents were found',
  plugin: 'none of the selected agents were found',
  mcp: 'none of the selected agents were found',
}

const conditionsOf = (rows: readonly AttentionRow[]): AttentionSurface => ({
  kind: 'conditions',
  rows,
})

const agentsAcross = `${AVAILABLE} of ${SELECTED} selected`

export const STATE_FACTS: Readonly<Record<DashboardState, StateFacts>> = {
  scanning: {
    freshness: 'Scanned 2 minutes ago',
    description: NORMAL_DESCRIPTION,
    isScanning: true,
    isFailedScan: false,
    counts: 'last-scan',
    available: AVAILABLE,
    captions: ACROSS_SELECTED,
    agentsCaption: agentsAcross,
    attention: conditionsOf(ATTENTION_ROWS),
  },
  'no-scan': {
    freshness: 'No scan has finished yet',
    description: 'Nothing has been read yet. The first scan fills these in.',
    isScanning: false,
    isFailedScan: false,
    counts: 'none',
    available: 0,
    captions: NO_SCAN_CAPTIONS,
    agentsCaption: 'availability arrives with the first scan',
    attention: { kind: 'no-scan' },
  },
  'nothing-found': {
    freshness: 'Scanned 2 minutes ago',
    description: 'The scan finished and found nothing in the selected agents’ folders.',
    isScanning: false,
    isFailedScan: false,
    counts: 'none',
    available: SELECTED,
    captions: ACROSS_SELECTED,
    agentsCaption: `${SELECTED} of ${SELECTED} selected`,
    attention: { kind: 'clear' },
    zeroPanel: {
      icon: FolderSearch,
      title: 'Nothing found',
      description: 'No skills, plugins or MCP entries were found. Agent Hub read:',
      folders: FOLDERS,
      action: { label: 'Rescan' },
    },
  },
  'no-agents': {
    freshness: 'No agents selected',
    description: 'No agents are selected, so nothing is being read.',
    isScanning: false,
    isFailedScan: false,
    counts: 'none',
    available: 0,
    captions: NO_AGENTS_CAPTIONS,
    agentsCaption: 'no agents selected',
    attention: { kind: 'clear' },
    zeroPanel: {
      icon: Bot,
      title: 'No agents are selected',
      description: 'Nothing is being read. Choose at least one agent, and the next scan fills these counts in.',
      folders: [],
      action: { label: 'Settings → Agents', to: '/settings/agents' },
    },
  },
  unreadable: {
    freshness: 'Scanned 2 minutes ago',
    description: 'One source could not be read, so one count is only what was readable.',
    isScanning: false,
    isFailedScan: false,
    counts: 'last-scan',
    available: AVAILABLE,
    captions: { ...ACROSS_SELECTED, plugin: 'Unreadable — readable entries only' },
    agentsCaption: agentsAcross,
    attention: conditionsOf(ATTENTION_ROWS),
    degradation: {
      title: 'Claude Code’s plugin source',
      description:
        'This source could not be read, so Plugin installations is only what was readable there — unknown, not zero.',
      path: '~/.claude/plugins',
    },
  },
  attention: {
    freshness: 'Scanned 2 minutes ago',
    description: NORMAL_DESCRIPTION,
    isScanning: false,
    isFailedScan: false,
    counts: 'last-scan',
    available: AVAILABLE,
    captions: ACROSS_SELECTED,
    agentsCaption: agentsAcross,
    attention: conditionsOf(ATTENTION_ROWS),
  },
  'failed-scan': {
    freshness: 'Last good scan: 2 minutes ago',
    description: 'The last scan did not finish. These are the numbers from the one before it.',
    isScanning: false,
    isFailedScan: true,
    counts: 'last-scan',
    available: AVAILABLE,
    captions: ACROSS_SELECTED,
    agentsCaption: agentsAcross,
    attention: conditionsOf(ATTENTION_ROWS),
  },
  'awaiting-scan': {
    freshness: 'Waiting for the next scan',
    description: 'The selection changed after the last scan, so availability is not known yet.',
    isScanning: false,
    isFailedScan: false,
    // dashboard-ux.md: counts are the last scan's and do not reset when the
    // selection changes; only availability is unknown.
    counts: 'last-scan',
    available: 0,
    captions: LAST_SCAN_CAPTIONS,
    agentsCaption: 'not observed yet',
    attention: { kind: 'clear' },
    zeroPanel: {
      icon: RefreshCw,
      title: 'Waiting for the next scan',
      description:
        'The agents you selected have not been observed yet. Counts still stand from the last scan; availability arrives when this one finishes.',
      folders: [],
      action: { label: 'Rescan' },
    },
  },
  'none-available': {
    freshness: 'Scanned 2 minutes ago',
    description: 'None of the selected agents’ folders were found on this Mac.',
    isScanning: false,
    isFailedScan: false,
    counts: 'none',
    available: 0,
    captions: NONE_FOUND_CAPTIONS,
    agentsCaption: 'none were found',
    attention: { kind: 'clear' },
    zeroPanel: {
      icon: FolderX,
      title: 'None of the selected agents were found',
      description: 'Agent Hub looked in these folders and found none of them:',
      folders: FOLDERS,
      action: { label: 'Rescan' },
    },
  },
  'attention-empty': {
    freshness: 'Scanned 2 minutes ago',
    description: NORMAL_DESCRIPTION,
    isScanning: false,
    isFailedScan: false,
    counts: 'last-scan',
    available: AVAILABLE,
    captions: ACROSS_SELECTED,
    agentsCaption: agentsAcross,
    attention: { kind: 'clear' },
  },
  'attention-heavy': {
    freshness: 'Scanned 2 minutes ago',
    description: NORMAL_DESCRIPTION,
    isScanning: false,
    isFailedScan: false,
    counts: 'last-scan',
    available: AVAILABLE,
    captions: ACROSS_SELECTED,
    agentsCaption: agentsAcross,
    attention: conditionsOf(HEAVY_ROWS),
  },
}
