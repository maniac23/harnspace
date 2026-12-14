// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import type { AgentId } from '../../src/shared/agents'
import type { AppState } from '../../src/shared/ipc/state'
import type { RecoverySummary } from '../../src/shared/journal'
import { RESOURCE_KINDS, type AgentObservation, type ScanResult } from '../../src/shared/scan'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { availabilityOf } from '../support/scan-fixtures'

/**
 * The Dashboard's per-kind error state (`docs/product/dashboard-ux.md`): a kind
 * the scan could not read whole says so beside its count, names the source and
 * offers Reveal for that source. The count stays what the scan could read, and
 * one degraded kind never marks another.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor]

const observation = (overrides: Partial<AgentObservation> = {}): AgentObservation => ({
  agentId: 'claude-code',
  available: true,
  kinds: { skill: 'ok', plugin: 'ok', mcp: 'ok' },
  counts: { skill: 3, plugin: 1, mcp: 0 },
  ...overrides,
})

const scanOf = (overrides: Partial<ScanResult> = {}): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-23T10:00:00.000Z',
  completedAt: '2026-11-23T10:00:01.000Z',
  agents: [observation()],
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

const appState = (
  scan: ScanResult | null,
  agentSelection: readonly AgentId[] = ['claude-code', 'codex'],
  availability: AppState['availability'] = availabilityOf(scan),
): AppState => ({
  revision: 1,
  appVersion: '0.0.0',
  setupCompleted: true,
  settings: { theme: 'system', agentSelection: [...agentSelection] },
  availability,
  adapters,
  scan,
  lastScanOutcome: scan === null ? null : { kind: 'ok', generation: scan.generation },
  backups: [],
  backupsPruned: 0,
  recoveries: [],
})

const recovery = (overrides: Partial<RecoverySummary> = {}): RecoverySummary => ({
  journalId: 'jrn_unresolved',
  operation: 'install',
  action: 'unresolved',
  from: 'swapped',
  to: 'unresolved',
  backupId: 'bkp_kept',
  ...overrides,
})

const calls = { reveal: vi.fn() }

interface Mounted {
  readonly wrapper: VueWrapper
  readonly router: Router
}

const mounted: VueWrapper[] = []

const mountDashboard = async (state: AppState): Promise<Mounted> => {
  const pinia = createPinia()
  setActivePinia(pinia)
  expect(useAppStateStore().ingest(state)).toBe(true)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/dashboard')
  await router.isReady()

  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()

  return { wrapper, router }
}

beforeEach(() => {
  calls.reveal.mockReset().mockResolvedValue({ ok: true, data: null })
  vi.stubGlobal('harnspace', { system: { reveal: calls.reveal } })
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
})

const degradedScan = (): ScanResult =>
  scanOf({
    counters: {
      filesRead: 0,
      sourcesRead: 5,
      sourcesAbsent: 0,
      sourcesUnreadable: 1,
      installationsProduced: 0,
      shadowed: 0,
    },
    agents: [
      observation({
        agentId: 'claude-code',
        kinds: { skill: 'unreadable', plugin: 'ok', mcp: 'ok' },
        counts: { skill: 3, plugin: 1, mcp: 0 },
      }),
      observation({
        agentId: 'codex',
        kinds: { skill: 'ok', plugin: 'partial', mcp: 'ok' },
        counts: { skill: 0, plugin: 2, mcp: 1 },
      }),
    ],
    problems: [
      {
        code: 'source-unreadable',
        severity: 'kind-unavailable',
        path: '~/.claude/skills',
        message: 'EACCES: permission denied',
      },
      {
        code: 'truncated-listing',
        severity: 'kind-partial',
        path: '~/.codex/plugins/cache',
        message: 'more than 10,000 entries',
      },
    ],
  })

describe('the Dashboard', () => {
  it('says an unreadable kind is unknown, names its source and keeps the count that was read', async () => {
    const { wrapper } = await mountDashboard(appState(degradedScan()))
    const card = wrapper.get('[data-testid="dashboard-kind-card"][data-kind="skill"]')

    expect(card.get('[data-testid="dashboard-count-skill"]').text()).toBe('3')

    const error = card.get('[data-testid="dashboard-kind-error"]')
    expect(error.attributes('data-agent-id')).toBe('claude-code')
    expect(error.attributes('data-state')).toBe('unreadable')
    expect(error.text()).toContain('Unreadable')
    expect(error.text()).toContain('Claude Code')
    expect(error.text()).toContain('~/.claude/skills')
    expect(card.find('[data-testid="dashboard-kind-reveal"]').exists()).toBe(true)
  })

  it('keeps a degradation with its own kind and calls a partial one partial', async () => {
    const { wrapper } = await mountDashboard(appState(degradedScan()))
    const mcpCard = wrapper.get('[data-testid="dashboard-kind-card"][data-kind="mcp"]')
    expect(mcpCard.find('[data-testid="dashboard-kind-error"]').exists()).toBe(false)

    const pluginCard = wrapper.get('[data-testid="dashboard-kind-card"][data-kind="plugin"]')
    const error = pluginCard.get('[data-testid="dashboard-kind-error"]')
    expect(error.attributes('data-agent-id')).toBe('codex')
    expect(error.attributes('data-state')).toBe('partial')
    expect(error.text()).toContain('Partial')
    expect(error.text()).toContain('Codex')
    expect(error.text()).toContain('~/.codex/plugins/cache')
    expect(error.text()).toContain('Some entries in this folder were not read.')
  })

  it('names the configuration file a whole source failed to parse, not a plugin manifest', async () => {
    const scan = scanOf({
      agents: [observation({ kinds: { skill: 'ok', plugin: 'ok', mcp: 'unreadable' } })],
      problems: [
        {
          code: 'source-unreadable',
          severity: 'kind-unavailable',
          path: '~/.claude.json',
          message: 'EACCES: permission denied',
        },
      ],
    })
    const { wrapper } = await mountDashboard(appState(scan, ['claude-code']))
    const error = wrapper.get(
      '[data-testid="dashboard-kind-card"][data-kind="mcp"] [data-testid="dashboard-kind-error"]',
    )

    expect(error.text()).toContain('This configuration file could not be read.')
    expect(error.text()).toContain('unknown, not empty')
  })

  it('reveals the degraded kind’s own source, not the agent’s first path', async () => {
    const { wrapper } = await mountDashboard(appState(degradedScan()))

    await wrapper
      .get('[data-testid="dashboard-kind-card"][data-kind="skill"] [data-testid="dashboard-kind-reveal"]')
      .trigger('click')
    await flushPromises()

    expect(calls.reveal).toHaveBeenCalledWith({ kind: 'source', agentId: 'claude-code', sourceId: 'skills-native' })
  })

  it('does not report a degradation for an agent that is no longer selected', async () => {
    const { wrapper } = await mountDashboard(appState(degradedScan(), ['claude-code']))
    const pluginCard = wrapper.get('[data-testid="dashboard-kind-card"][data-kind="plugin"]')

    expect(pluginCard.find('[data-testid="dashboard-kind-error"]').exists()).toBe(false)
  })

  it('marks a degraded kind even when the scan named no source, without inventing a Reveal target', async () => {
    const { wrapper } = await mountDashboard(
      appState(scanOf({ agents: [observation({ kinds: { skill: 'partial', plugin: 'ok', mcp: 'ok' } })] }), [
        'claude-code',
      ]),
    )
    const card = wrapper.get('[data-testid="dashboard-kind-card"][data-kind="skill"]')

    expect(card.get('[data-testid="dashboard-kind-error"]').text()).toContain('Partial')
    expect(card.find('[data-testid="dashboard-kind-reveal"]').exists()).toBe(false)
  })

  it('shows an em dash, not zero, for counts and availability before the first scan', async () => {
    const { wrapper } = await mountDashboard(appState(null))

    for (const kind of RESOURCE_KINDS) {
      expect(wrapper.get(`[data-testid="dashboard-count-${kind}"]`).text()).toBe('—')
    }
    expect(wrapper.get('[data-testid="dashboard-agents-available"]').text()).toBe('—')

    const notice = wrapper.get('[data-testid="dashboard-notice"]')
    expect(notice.text()).toContain('No scan has finished yet')
    expect(notice.text()).toContain('unknown')
    expect(wrapper.find('[data-testid="attention-no-scan"]').exists()).toBe(true)
  })

  it('shows live availability before the first scan without pretending it observed counts', async () => {
    const { wrapper } = await mountDashboard(
      appState(null, ['claude-code'], [{ agentId: 'claude-code', isAvailable: true }]),
    )

    expect(wrapper.get('[data-testid="dashboard-agents-available"]').text()).toBe('1')
    expect(wrapper.get('[data-testid="dashboard-count-skill"]').text()).toBe('—')

    const notice = wrapper.get('[data-testid="dashboard-notice"]')
    expect(notice.text()).toContain('Counts are unknown')
    expect(notice.text()).toContain('availability is checked from the agents’ folders')
  })

  it('names Settings → Agents instead of drawing zeros when no agent is selected', async () => {
    const { wrapper } = await mountDashboard(appState(scanOf(), []))

    expect(wrapper.get('[data-testid="dashboard-count-skill"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="dashboard-agents-available"]').text()).toBe('—')

    const notice = wrapper.get('[data-testid="dashboard-notice"]')
    expect(notice.attributes('data-variant')).toBe('no-agents')
    expect(notice.text()).toContain('No agents are selected')
    expect(notice.get('a').attributes('href')).toBe('/settings/agents')
  })

  it('keeps the last counts and calls only availability unknown while awaiting a scan', async () => {
    const scan = scanOf({
      agents: [observation({ available: false, counts: { skill: 2, plugin: 1, mcp: 0 } })],
    })
    const { wrapper } = await mountDashboard(appState(scan, ['claude-code', 'codex']))

    expect(wrapper.get('[data-testid="dashboard-count-skill"]').text()).toBe('2')
    expect(wrapper.get('[data-testid="dashboard-count-plugin"]').text()).toBe('1')
    expect(wrapper.get('[data-testid="dashboard-agents-available"]').text()).toBe('0')
    expect(wrapper.get('[data-testid="dashboard-agents-available"]').text()).not.toBe('—')
    expect(wrapper.text()).toContain('1 of 2 selected checked')

    const notice = wrapper.get('[data-testid="dashboard-notice"]')
    expect(notice.attributes('data-variant')).toBe('awaiting-scan')
    expect(notice.text()).toContain('Waiting for the next scan')
    expect(notice.text()).toContain('Counts still stand from the last scan')
    expect(notice.text()).toContain('availability is checked from the agents’ folders')
    expect(notice.text()).not.toContain('availability arrives when this one finishes')
    expect(notice.text()).not.toContain('None of the selected agents were found')
  })

  it('keeps a known zero when none of the selected agents were found and names their folders', async () => {
    const scan = scanOf({
      agents: [
        observation({ available: false, counts: { skill: 0, plugin: 0, mcp: 0 } }),
        observation({
          agentId: 'codex',
          available: false,
          counts: { skill: 0, plugin: 0, mcp: 0 },
        }),
      ],
    })
    const { wrapper } = await mountDashboard(appState(scan))

    for (const kind of RESOURCE_KINDS) {
      expect(wrapper.get(`[data-testid="dashboard-count-${kind}"]`).text()).toBe('0')
    }
    expect(wrapper.get('[data-testid="dashboard-agents-available"]').text()).toBe('0')

    const notice = wrapper.get('[data-testid="dashboard-notice"]')
    expect(notice.attributes('data-variant')).toBe('none-available')
    expect(notice.text()).toContain('None of the selected agents were found')
    expect(notice.text()).toContain('~/.claude')
    expect(notice.text()).toContain('~/.codex')
    expect(notice.text()).toContain('Rescan')
  })

  it('lets some availability win over an unobserved agent and draws the attention list', async () => {
    const scan = scanOf({
      agents: [observation({ counts: { skill: 3, plugin: 1, mcp: 2 } })],
    })
    const { wrapper } = await mountDashboard(appState(scan, ['claude-code', 'codex']))

    expect(wrapper.get('[data-testid="dashboard-count-skill"]').text()).toBe('3')
    expect(wrapper.get('[data-testid="dashboard-count-mcp"]').text()).toBe('2')
    expect(wrapper.get('[data-testid="dashboard-agents-available"]').text()).toBe('1')
    expect(wrapper.find('[data-testid="dashboard-notice"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="dashboard-attention"]').exists()).toBe(true)
  })

  it('counts only the selected agents once availability is known', async () => {
    const scan = scanOf({
      agents: [
        observation({ counts: { skill: 3, plugin: 1, mcp: 0 } }),
        observation({ agentId: 'codex', counts: { skill: 5, plugin: 2, mcp: 4 } }),
      ],
    })
    const { wrapper } = await mountDashboard(appState(scan, ['claude-code']))

    expect(wrapper.get('[data-testid="dashboard-count-skill"]').text()).toBe('3')
    expect(wrapper.get('[data-testid="dashboard-count-plugin"]').text()).toBe('1')
    expect(wrapper.get('[data-testid="dashboard-count-mcp"]').text()).toBe('0')
    expect(wrapper.get('[data-testid="dashboard-agents-available"]').text()).toBe('1')
  })

  it('gives a known zero a reason when the scan found nothing', async () => {
    const scan = scanOf({
      agents: [observation({ counts: { skill: 0, plugin: 0, mcp: 0 } })],
    })
    const { wrapper } = await mountDashboard(appState(scan, ['claude-code']))

    expect(wrapper.get('[data-testid="dashboard-count-skill"]').text()).toBe('0')

    const notice = wrapper.get('[data-testid="dashboard-notice"]')
    expect(notice.attributes('data-variant')).toBe('nothing-found')
    expect(notice.text()).toContain('Nothing found')
    expect(notice.text()).toContain('~/.claude')
    expect(notice.text()).toContain('Rescan')
  })

  it('does not call an unreadable kind empty when its count is zero', async () => {
    const scan = scanOf({
      agents: [
        observation({
          kinds: { skill: 'unreadable', plugin: 'ok', mcp: 'ok' },
          counts: { skill: 0, plugin: 0, mcp: 0 },
        }),
      ],
      problems: [
        {
          code: 'source-unreadable',
          severity: 'kind-unavailable',
          path: '~/.claude/skills',
          message: 'The folder could not be read.',
        },
      ],
    })
    const { wrapper } = await mountDashboard(appState(scan, ['claude-code']))

    expect(wrapper.get('[data-testid="dashboard-count-skill"]').text()).toBe('0')
    expect(wrapper.find('[data-testid="dashboard-kind-error"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="dashboard-notice"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="dashboard-attention"]').exists()).toBe(true)
  })

  it('says what launch recovery did, one neutral notice per action', async () => {
    const state = {
      ...appState(scanOf()),
      recoveries: [
        recovery({ journalId: 'jrn_failed', action: 'failed', from: 'staged', to: 'failed', backupId: undefined }),
        recovery({
          journalId: 'jrn_committed',
          action: 'committed',
          from: 'verified',
          to: 'committed',
          backupId: undefined,
        }),
        recovery(),
      ],
    }
    const { wrapper } = await mountDashboard(state)
    const notices = wrapper.findAll('[data-testid="dashboard-recovery-notice"]')

    expect(notices.map((notice) => notice.attributes('data-action'))).toEqual(['unresolved', 'failed', 'committed'])
    expect(notices.map((notice) => notice.text().replace(/\s+/g, ' ').trim())).toEqual([
      'An interrupted write could not be rolled back. Its backup is kept; open Backups to restore it. Open Backups',
      'An interrupted write was found. Harnspace restored the previous state from its backup.',
      'An interrupted write was found. Harnspace finished it; the files were already verified. Verified',
    ])
    expect(notices[2]?.find('[data-testid="dashboard-recovery-verified"]').exists()).toBe(true)
    expect(notices[0]?.find('[data-testid="dashboard-recovery-verified"]').exists()).toBe(false)
    expect(notices[1]?.find('[data-testid="dashboard-recovery-verified"]').exists()).toBe(false)
  })

  it('renders no recovery notice on a clean launch', async () => {
    const { wrapper } = await mountDashboard(appState(scanOf()))

    expect(wrapper.find('[data-testid="dashboard-recovery-notice"]').exists()).toBe(false)
  })

  it('keeps a dismissed notice dismissed when the state refreshes', async () => {
    const state = { ...appState(scanOf()), recoveries: [recovery()] }
    const { wrapper, router } = await mountDashboard(state)
    const store = useAppStateStore()

    await wrapper
      .get('[data-testid="dashboard-recovery-notice"][data-action="unresolved"] [data-testid="notice-dismiss"]')
      .trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="dashboard-recovery-notice"][data-action="unresolved"]').exists()).toBe(false)

    expect(store.ingest({ ...state, revision: 2 })).toBe(true)
    await flushPromises()
    expect(wrapper.find('[data-testid="dashboard-recovery-notice"][data-action="unresolved"]').exists()).toBe(false)

    await router.push('/skills')
    await flushPromises()
    await router.push('/dashboard')
    await flushPromises()
    expect(wrapper.find('[data-testid="dashboard-recovery-notice"][data-action="unresolved"]').exists()).toBe(false)
  })

  it('shows an unresolved recovery in needs attention and reveals its backup', async () => {
    const { wrapper } = await mountDashboard({ ...appState(null), recoveries: [recovery()] })

    const row = wrapper.get('[data-testid="attention-recovery-row"]')
    expect(row.text()).toContain('Unresolved')
    expect(row.text()).toContain('Install interrupted')
    expect(row.text()).toContain('bkp_kept')
    expect(wrapper.get('[data-testid="dashboard-attention-count"]').text()).toBe('1 condition')

    await row.get('[data-testid="attention-recovery-reveal"]').trigger('click')
    await flushPromises()
    expect(calls.reveal).toHaveBeenCalledWith({ kind: 'backup', backupId: 'bkp_kept' })
  })
})
