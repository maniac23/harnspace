// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { copilotVscodeDescriptor } from '../../src/main/adapters/copilot-vscode/descriptor'
import { cursorDescriptor } from '../../src/main/adapters/cursor/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import { AGENT_IDS, type AgentId } from '../../src/shared/agents'
import type { AppState } from '../../src/shared/ipc/state'
import type { AgentObservation, Problem, ScanResult } from '../../src/shared/scan'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'

/**
 * Setup against the renderer store: disclosure, selection, theme, the scan with
 * its progress and cancel, Skip's convergence and the keyboard focus a step
 * change moves. No channel is mocked beyond the bridge calls Setup makes.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor, cursorDescriptor, copilotVscodeDescriptor]

const observation = (agentId: AgentId, isAvailable: boolean): AgentObservation => ({
  agentId,
  available: isAvailable,
  kinds: { skill: 'ok', plugin: 'empty', mcp: 'empty' },
  counts: { skill: 0, plugin: 0, mcp: 0 },
})

const scan: ScanResult = {
  generation: 1,
  startedAt: '2026-11-23T09:00:00.000Z',
  completedAt: '2026-11-23T09:00:01.000Z',
  agents: AGENT_IDS.map((agentId) =>
    observation(agentId, agentId === 'claude-code' || agentId === 'codex' || agentId === 'cursor'),
  ),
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
}

const appState = (overrides: Partial<AppState> = {}): AppState => ({
  revision: 1,
  appVersion: '1.2.3',
  setupCompleted: false,
  settings: { theme: 'system', agentSelection: [...AGENT_IDS] },
  adapters,
  scan,
  backups: [],
  backupsPruned: 0,
  ...overrides,
})

interface BridgeCalls {
  readonly completeSetup: ReturnType<typeof vi.fn>
  readonly setSettings: ReturnType<typeof vi.fn>
  readonly startScan: ReturnType<typeof vi.fn>
  readonly cancelScan: ReturnType<typeof vi.fn>
  readonly reveal: ReturnType<typeof vi.fn>
}

const calls: BridgeCalls = {
  completeSetup: vi.fn(),
  setSettings: vi.fn(),
  startScan: vi.fn(),
  cancelScan: vi.fn(),
  reveal: vi.fn(),
}

const mounted: VueWrapper[] = []

const mountSetup = async (path = '/setup/1', state = appState()): Promise<{ wrapper: VueWrapper; router: Router }> => {
  const pinia = createPinia()
  setActivePinia(pinia)
  expect(useAppStateStore().ingest(state)).toBe(true)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()

  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()

  return { wrapper, router }
}

beforeEach(() => {
  calls.completeSetup.mockReset().mockResolvedValue({ ok: true, data: null })
  calls.setSettings.mockReset().mockResolvedValue({ ok: true, data: null })
  calls.startScan.mockReset().mockResolvedValue({ ok: true, data: null })
  calls.cancelScan.mockReset().mockResolvedValue({ ok: true, data: null })
  calls.reveal.mockReset().mockResolvedValue({ ok: true, data: null })

  vi.stubGlobal('agentHub', {
    app: { completeSetup: calls.completeSetup },
    settings: { set: calls.setSettings },
    scan: { start: calls.startScan, cancel: calls.cancelScan },
    system: { reveal: calls.reveal },
  })
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
})

describe('Setup', () => {
  it('discloses every folder before reading, with the log sentence and no permission prompt', async () => {
    const { wrapper } = await mountSetup()

    expect(wrapper.get('[data-testid="setup-title"]').text()).toBe('What Agent Hub reads')
    expect(wrapper.findAll('[data-testid="setup-agent"]')).toHaveLength(5)
    expect(wrapper.get('[data-testid="setup-log-disclosure"]').text()).toContain('~/Library/Logs/Agent Hub')
    expect(wrapper.get('[data-testid="setup-log-disclosure"]').text()).toContain('nothing leaves this Mac')

    const claude = wrapper.get('[data-agent-id="claude-code"]')
    expect(claude.get('[data-testid="setup-agent-name"]').text()).toBe('Claude Code')
    expect(claude.get('[data-testid="setup-agent-availability"]').text()).toBe('Available')
    expect(
      claude.findAll('[data-testid="setup-agent-path"]').some((path) => path.text().includes('~/.claude/skills')),
    ).toBe(true)

    const copilot = wrapper.get('[data-agent-id="copilot-vscode"]')
    expect(copilot.get('[data-testid="setup-agent-availability"]').text()).toBe('Not available')
  })

  it('moves to the next step, focuses its heading, and back without losing the route', async () => {
    const { wrapper, router } = await mountSetup()

    await wrapper.get('[data-testid="setup-next"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/setup/2')
    expect(wrapper.get('[data-testid="setup-title"]').text()).toBe('Agents to scan')
    expect(document.activeElement).toBe(wrapper.get('[data-testid="setup-title"]').element)

    await wrapper.get('[data-testid="setup-back"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/setup/1')
  })

  it('writes the agent selection and greys out an unavailable agent', async () => {
    const { wrapper } = await mountSetup('/setup/2')

    const codex = wrapper.get('[data-agent-id="codex"]')
    const codexToggle = codex.get('[data-testid="setup-agent-toggle"]')
    expect((codexToggle.element as HTMLInputElement).checked).toBe(true)
    expect(codexToggle.attributes('disabled')).toBeUndefined()

    await codexToggle.setValue(false)
    await flushPromises()

    expect(calls.setSettings).toHaveBeenCalledWith({
      agentSelection: ['claude-code', 'opencode', 'cursor', 'copilot-vscode'],
    })

    const copilot = wrapper.get('[data-agent-id="copilot-vscode"]')
    expect(copilot.get('[data-testid="setup-agent-toggle"]').attributes('disabled')).toBeDefined()
    expect(copilot.get('[data-testid="setup-agent-choice-availability"]').text()).toBe('Not available')
    expect(copilot.get('[data-testid="setup-agent-choice-path"]').text()).toContain('~/.')
  })

  it('writes the theme choice and reflects the pushed value', async () => {
    const { wrapper, router } = await mountSetup('/setup/3')
    const store = useAppStateStore()

    await wrapper.get('[data-theme-value="dark"] input').setValue(true)
    await flushPromises()

    expect(calls.setSettings).toHaveBeenCalledWith({ theme: 'dark' })
    expect(router.currentRoute.value.fullPath).toBe('/setup/3')

    store.ingest(appState({ revision: 2, settings: { theme: 'dark', agentSelection: [...AGENT_IDS] } }))
    await flushPromises()

    expect((wrapper.get('[data-theme-value="dark"] input').element as HTMLInputElement).checked).toBe(true)
  })

  it('starts the initial scan, shows per-agent progress, and cancels it', async () => {
    const { wrapper } = await mountSetup('/setup/4')
    const store = useAppStateStore()

    expect(calls.startScan).toHaveBeenCalledTimes(1)

    store.ingestProgress({ generation: 2, agentId: 'codex', sourceId: 'skills-native', index: 2, total: 4 })
    await flushPromises()

    expect(wrapper.get('[data-testid="setup-scan-progress"]').text()).toContain('Codex')
    expect(wrapper.get('[data-testid="setup-scan-progress"]').text()).toContain('2 of 4')

    await wrapper.get('[data-testid="setup-scan-cancel"]').trigger('click')
    await flushPromises()

    expect(calls.cancelScan).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="setup-scan-state"]').text()).toBe('Scan cancelled')
    expect(wrapper.find('[data-testid="setup-scan-start"]').exists()).toBe(true)
  })

  it('shows an unreadable path with its state and Reveal rather than a permission prompt', async () => {
    const problem: Problem = {
      code: 'source-unreadable',
      severity: 'kind-unavailable',
      path: '~/.claude/skills',
      message: 'The folder could not be read.',
    }
    const unreadable: ScanResult = {
      ...scan,
      agents: scan.agents.map((agent) =>
        agent.agentId === 'claude-code' ? { ...agent, kinds: { ...agent.kinds, skill: 'unreadable' as const } } : agent,
      ),
      problems: [problem],
    }

    const { wrapper } = await mountSetup('/setup/1', appState({ scan: unreadable }))
    const claude = wrapper.get('[data-agent-id="claude-code"]')

    expect(claude.get('[data-testid="setup-path-unreadable"]').text()).toBe('Not readable')

    const skills = claude
      .findAll('[data-testid="setup-agent-path"]')
      .find((path) => path.text().includes('~/.claude/skills'))
    if (skills === undefined) throw new Error('the skills path was not disclosed')

    await skills.get('[data-testid="setup-path-reveal"]').trigger('click')
    await flushPromises()

    expect(calls.reveal).toHaveBeenCalledWith({ kind: 'source', agentId: 'claude-code', sourceId: 'skills-native' })
  })

  it('lands a zero-agent machine on a Dashboard of zeroes with an explanation', async () => {
    const none: ScanResult = {
      ...scan,
      agents: AGENT_IDS.map((agentId) => observation(agentId, false)),
    }

    const { wrapper, router } = await mountSetup('/setup/2', appState({ scan: none }))

    expect(
      wrapper
        .findAll('[data-testid="setup-agent-toggle"]')
        .every((toggle) => toggle.attributes('disabled') !== undefined),
    ).toBe(true)
    expect(wrapper.get('[data-testid="setup-no-agents"]').text()).toContain('None of the five agents were found')

    await wrapper.get('[data-testid="setup-skip"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/dashboard')
    expect(wrapper.get('[data-testid="dashboard-notice"]').text()).toContain('None of the selected agents were found')
    expect(wrapper.get('[data-testid="dashboard-count-skill"]').text()).toBe('0')
  })

  it('lands on the Dashboard from Skip on every step, with the same completion call as Finish', async () => {
    for (const step of [1, 2, 3, 4]) {
      const { wrapper, router } = await mountSetup(`/setup/${step}`)

      await wrapper.get('[data-testid="setup-skip"]').trigger('click')
      await flushPromises()

      expect(calls.completeSetup, `step ${step} did not record completion`).toHaveBeenCalled()
      expect(router.currentRoute.value.fullPath).toBe('/dashboard')

      calls.completeSetup.mockClear()
    }
  })

  it('finishes Setup and routes to the Dashboard', async () => {
    const { wrapper, router } = await mountSetup('/setup/4')

    await wrapper.get('[data-testid="setup-finish"]').trigger('click')
    await flushPromises()

    expect(calls.completeSetup).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.fullPath).toBe('/dashboard')
  })

  it('exposes every step’s controls as native, focusable elements, Skip included', async () => {
    for (const step of [1, 2, 3, 4]) {
      const { wrapper } = await mountSetup(`/setup/${step}`)

      const controls = wrapper.findAll('button, input, a[href]')
      expect(controls.length, `step ${step} has no controls`).toBeGreaterThan(0)

      for (const control of controls) {
        const element = control.element as HTMLInputElement | HTMLButtonElement | HTMLAnchorElement
        if ('disabled' in element && element.disabled) continue
        expect(element.tabIndex, `step ${step} has a control outside the tab order`).toBeGreaterThanOrEqual(0)
      }

      expect((wrapper.get('[data-testid="setup-skip"]').element as HTMLElement).tabIndex).toBeGreaterThanOrEqual(0)
    }
  })

  it('normalises a step outside 1–4 rather than rendering an invented one', async () => {
    const { wrapper, router } = await mountSetup('/setup/9')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/setup/1')
    expect(wrapper.get('[data-testid="setup-title"]').text()).toBe('What Agent Hub reads')
  })
})
