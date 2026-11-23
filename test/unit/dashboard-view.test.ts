// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import type { AgentId } from '../../src/shared/agents'
import type { AppState } from '../../src/shared/ipc/state'
import type { AgentObservation, ScanResult } from '../../src/shared/scan'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'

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

const appState = (scan: ScanResult, agentSelection: readonly AgentId[] = ['claude-code', 'codex']): AppState => ({
  revision: 1,
  appVersion: '0.0.0',
  setupCompleted: true,
  settings: { theme: 'system', agentSelection: [...agentSelection] },
  adapters,
  scan,
  backups: [],
  backupsPruned: 0,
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
  vi.stubGlobal('agentHub', { system: { reveal: calls.reveal } })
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
})
