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
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import { AGENT_IDS, type AgentId } from '../../src/shared/agents'
import type { AppState } from '../../src/shared/ipc/state'
import type { AgentObservation, Problem, ScanResult } from '../../src/shared/scan'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { installation } from '../support/scan-fixtures'

/**
 * Setup against the renderer store: disclosure, selection, theme, the scan with
 * its progress and cancel, Skip's convergence and the keyboard focus a step
 * change moves. No channel is mocked beyond the bridge calls Setup makes.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor, cursorDescriptor, copilotVscodeDescriptor]

const unverifiedAdapters: readonly AdapterDescriptor[] = adapters.map((adapter) =>
  adapter.agentId === 'cursor'
    ? { ...adapter, verification: { status: 'unverified', note: 'Cursor’s loaded list has not been observed.' } }
    : adapter,
)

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

const appState = (overrides: Partial<AppState> = {}): AppState => {
  const effectiveScan = overrides.scan === undefined ? scan : overrides.scan
  return {
    revision: 1,
    appVersion: '1.2.3',
    setupCompleted: false,
    settings: { theme: 'system', agentSelection: [...AGENT_IDS] },
    availability: (effectiveScan?.agents ?? []).map((agent) => ({
      agentId: agent.agentId,
      isAvailable: agent.available,
    })),
    adapters,
    scan: effectiveScan,
    lastScanOutcome: effectiveScan === null ? null : { kind: 'ok', generation: effectiveScan.generation },
    backups: [],
    backupsPruned: 0,
    recoveries: [],
    ...overrides,
  }
}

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

  vi.stubGlobal('harnspace', {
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

    expect(wrapper.get('[data-testid="setup-title"]').text()).toBe('What Harnspace reads')
    expect(wrapper.findAll('[data-testid="setup-agent"]')).toHaveLength(5)
    expect(wrapper.get('[data-testid="setup-log-disclosure"]').text()).toContain('~/Library/Logs/Harnspace')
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

  it('leaves Cursor and the other verified agents unlabelled in both agent lists', async () => {
    const { wrapper: disclosure } = await mountSetup('/setup/1')
    const cursor = disclosure.get('[data-agent-id="cursor"]')
    expect(cursor.find('[data-testid="setup-agent-verification"]').exists()).toBe(false)
    expect(cursor.find('[data-testid="setup-agent-verification-note"]').exists()).toBe(false)

    const claude = disclosure.get('[data-agent-id="claude-code"]')
    expect(claude.find('[data-testid="setup-agent-verification"]').exists()).toBe(false)
    expect(claude.find('[data-testid="setup-agent-verification-note"]').exists()).toBe(false)

    const { wrapper: choices } = await mountSetup('/setup/2')
    const cursorChoice = choices.get('[data-agent-id="cursor"]')
    expect(cursorChoice.find('[data-testid="setup-agent-choice-verification"]').exists()).toBe(false)
    expect(cursorChoice.find('[data-testid="setup-agent-choice-verification-note"]').exists()).toBe(false)

    const claudeChoice = choices.get('[data-agent-id="claude-code"]')
    expect(claudeChoice.find('[data-testid="setup-agent-choice-verification"]').exists()).toBe(false)
  })

  it('marks an unverified adapter with its note in both agent lists', async () => {
    const { wrapper: disclosure } = await mountSetup('/setup/1', appState({ adapters: unverifiedAdapters }))
    const cursor = disclosure.get('[data-agent-id="cursor"]')
    expect(cursor.get('[data-testid="setup-agent-verification"]').text()).toBe('Unverified')
    expect(cursor.get('[data-testid="setup-agent-verification"]').attributes('data-verification')).toBe('unverified')
    expect(cursor.get('[data-testid="setup-agent-verification-note"]').text()).toContain(
      'loaded list has not been observed',
    )

    const { wrapper: choices } = await mountSetup('/setup/2', appState({ adapters: unverifiedAdapters }))
    const cursorChoice = choices.get('[data-agent-id="cursor"]')
    expect(cursorChoice.get('[data-testid="setup-agent-choice-verification"]').text()).toBe('Unverified')
    expect(cursorChoice.get('[data-testid="setup-agent-choice-verification"]').attributes('data-verification')).toBe(
      'unverified',
    )
    expect(cursorChoice.get('[data-testid="setup-agent-choice-verification-note"]').text()).toContain(
      'loaded list has not been observed',
    )
  })

  it('shows live availability before any scan and checks only the available agents', async () => {
    const beforeScan = appState({
      scan: null,
      availability: [
        { agentId: 'claude-code', isAvailable: true },
        { agentId: 'codex', isAvailable: false },
        { agentId: 'copilot-vscode', isAvailable: false },
      ],
      settings: { theme: 'system', agentSelection: ['claude-code'] },
    })

    const { wrapper: disclosure } = await mountSetup('/setup/1', beforeScan)
    expect(disclosure.get('[data-testid="setup-disclosure-before"]').text()).toContain('Nothing has been read yet')
    expect(disclosure.get('[data-agent-id="claude-code"] [data-testid="setup-agent-availability"]').text()).toBe(
      'Available',
    )
    expect(disclosure.get('[data-agent-id="codex"] [data-testid="setup-agent-availability"]').text()).toBe(
      'Not available',
    )
    expect(disclosure.get('[data-agent-id="opencode"] [data-testid="setup-agent-availability"]').text()).toBe(
      'Not scanned yet',
    )

    const { wrapper } = await mountSetup('/setup/2', beforeScan)
    const checked = wrapper
      .findAll('[data-testid="setup-agent-toggle"]')
      .filter((toggle) => (toggle.element as HTMLInputElement).checked)
    expect(checked.map((toggle) => toggle.element.closest('[data-agent-id]')?.getAttribute('data-agent-id'))).toEqual([
      'claude-code',
    ])
    expect(
      wrapper.get('[data-agent-id="codex"] [data-testid="setup-agent-toggle"]').attributes('disabled'),
    ).toBeDefined()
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
      agentSelection: ['claude-code', 'cursor'],
    })

    const copilot = wrapper.get('[data-agent-id="copilot-vscode"]')
    expect(copilot.get('[data-testid="setup-agent-toggle"]').attributes('disabled')).toBeDefined()
    expect(copilot.get('[data-testid="setup-agent-choice-availability"]').text()).toBe('Not available')
    expect(copilot.get('[data-testid="setup-agent-choice-path"]').text()).toContain('~/.')
  })

  it('blocks Continue with the reason stated when every available agent is deselected', async () => {
    const { wrapper } = await mountSetup('/setup/2')

    for (const agentId of ['claude-code', 'codex', 'cursor']) {
      await wrapper.get(`[data-agent-id="${agentId}"] [data-testid="setup-agent-toggle"]`).setValue(false)
    }
    await flushPromises()

    expect(wrapper.get('[data-testid="setup-blocked-reason"]').text()).toContain(
      'Select at least one agent to continue',
    )
    expect(wrapper.get('[data-testid="setup-next"]').attributes('disabled')).toBeDefined()
  })

  it('states that a re-run from Settings keeps the index, backups and choices', async () => {
    const { wrapper, router } = await mountSetup('/setup/1?restart=1')

    const notice = wrapper.get('[data-testid="setup-re-entry"]')
    expect(notice.text()).toContain('Setup is running again from Settings → About')
    expect(notice.text()).toContain('Nothing is deleted')

    await wrapper.get('[data-testid="setup-next"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/setup/2?restart=1')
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

  it('waits for Start scan, shows per-agent progress, and cancels it', async () => {
    const { wrapper } = await mountSetup('/setup/4', appState({ scan: null }))
    const store = useAppStateStore()

    expect(calls.startScan).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="setup-scan-state"]').text()).toBe('No scan has finished yet')
    expect(wrapper.get('[data-testid="setup-scan-count-skill"]').text()).toBe('—')

    await wrapper.get('[data-testid="setup-scan-start"]').trigger('click')
    await flushPromises()

    expect(calls.startScan).toHaveBeenCalledTimes(1)

    store.ingestProgress({ generation: 2, agentId: 'codex', sourceId: 'skills-native', index: 2, total: 4 })
    await flushPromises()

    expect(wrapper.get('[data-testid="setup-scan-progress"]').text()).toContain('Codex')
    expect(wrapper.get('[data-testid="setup-scan-progress"]').text()).toContain('2 of 4')

    await wrapper.get('[data-testid="setup-scan-cancel"]').trigger('click')
    await flushPromises()

    expect(calls.cancelScan).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="setup-scan-state"]').text()).toBe('Scan cancelled')
    expect(wrapper.find('[data-testid="setup-scan-again"]').exists()).toBe(true)

    store.ingest(appState({ revision: 2, scan: { ...scan, generation: 3 } }))
    await flushPromises()

    expect(wrapper.get('[data-testid="setup-scan-state"]').text()).toBe('Nothing found')
  })

  it('offers a retry when the scan cannot start and keeps the choices', async () => {
    calls.startScan.mockResolvedValue({ ok: false, error: { code: 'internal' } })
    const { wrapper } = await mountSetup('/setup/4', appState({ scan: null }))

    await wrapper.get('[data-testid="setup-scan-start"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="setup-scan-failure"]').text()).toContain('The scan failed')
    expect(wrapper.get('[data-testid="setup-scan-retry"]').text()).toBe('Retry scan')

    calls.startScan.mockResolvedValue({ ok: true, data: null })
    await wrapper.get('[data-testid="setup-scan-retry"]').trigger('click')
    await flushPromises()

    expect(calls.startScan).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="setup-scan-scanning"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="setup-scan-scanning"]').element.closest('[role="status"]')).not.toBeNull()
    expect(wrapper.get('[data-testid="setup-scan-progress"]').element.closest('[role="status"]')).not.toBeNull()
  })

  it('names the unreadable source and the Broken installation in a finished scan', async () => {
    const problem: Problem = {
      code: 'source-unreadable',
      severity: 'kind-unavailable',
      path: '~/.claude/skills',
      message: 'The folder could not be read.',
    }
    const degraded: ScanResult = {
      ...scan,
      agents: scan.agents.map((agent) =>
        agent.agentId === 'claude-code'
          ? {
              ...agent,
              kinds: { ...agent.kinds, skill: 'unreadable' as const },
              counts: { ...agent.counts, skill: 43 },
            }
          : agent,
      ),
      installations: [
        installation({
          name: 'release-notes',
          status: 'broken',
          problem: {
            code: 'parse-error',
            severity: 'resource-broken',
            path: '~/.claude/skills/release-notes/SKILL.md',
            message: 'The file has no YAML frontmatter.',
          },
        }),
      ],
      problems: [problem],
      counters: { ...scan.counters, sourcesUnreadable: 1, installationsProduced: 1 },
    }

    const { wrapper } = await mountSetup('/setup/4', appState({ scan: degraded }))

    expect(wrapper.get('[data-testid="setup-scan-count-skill"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="setup-scan-unreadable"]').text()).toContain('Claude Code')
    expect(wrapper.get('[data-testid="setup-scan-unreadable"]').text()).toContain('Not readable')
    expect(wrapper.get('[data-testid="setup-scan-broken"]').text()).toContain('release-notes')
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

  it('shows a selected agent with no availability fact checked and keeps it', async () => {
    const unknown = appState({
      scan: null,
      availability: [],
      settings: { theme: 'system', agentSelection: ['opencode'] },
    })
    const { wrapper } = await mountSetup('/setup/2', unknown)
    const toggle = wrapper.get('[data-agent-id="opencode"] [data-testid="setup-agent-toggle"]')

    expect(toggle.attributes('disabled')).toBeUndefined()
    expect((toggle.element as HTMLInputElement).checked).toBe(true)

    await wrapper.get('[data-testid="setup-skip"]').trigger('click')
    await flushPromises()

    expect(calls.setSettings).not.toHaveBeenCalled()
    expect(calls.completeSetup).toHaveBeenCalledOnce()
  })

  it('never shows a stored unavailable agent checked, and drops it on completion', async () => {
    const state = appState({
      settings: { theme: 'system', agentSelection: ['claude-code', 'copilot-vscode'] },
    })
    const { wrapper } = await mountSetup('/setup/2', state)
    const copilot = wrapper.get('[data-agent-id="copilot-vscode"]')
    const toggle = copilot.get('[data-testid="setup-agent-toggle"]')

    expect(toggle.attributes('disabled')).toBeDefined()
    expect((toggle.element as HTMLInputElement).checked).toBe(false)

    await wrapper.get('[data-testid="setup-skip"]').trigger('click')
    await flushPromises()

    expect(calls.setSettings).toHaveBeenCalledWith({ agentSelection: ['claude-code'] })
  })

  it('keeps a completed install’s stored selection when an agent folder is temporarily missing', async () => {
    const state = appState({
      setupCompleted: true,
      settings: { theme: 'system', agentSelection: ['claude-code', 'copilot-vscode'] },
    })
    const { wrapper } = await mountSetup('/setup/2', state)
    const copilot = wrapper.get('[data-agent-id="copilot-vscode"]')
    const toggle = copilot.get('[data-testid="setup-agent-toggle"]')

    expect(toggle.attributes('disabled')).toBeDefined()
    expect((toggle.element as HTMLInputElement).checked).toBe(true)

    await wrapper.get('[data-testid="setup-skip"]').trigger('click')
    await flushPromises()

    expect(calls.setSettings).not.toHaveBeenCalled()
    expect(calls.completeSetup).toHaveBeenCalledOnce()
  })

  it('lands a zero-agent machine on a Dashboard that explains the empty selection', async () => {
    const none: ScanResult = {
      ...scan,
      agents: AGENT_IDS.map((agentId) => observation(agentId, false)),
    }
    const emptySelection = appState({
      scan: none,
      settings: { theme: 'system', agentSelection: [] },
    })

    const { wrapper, router } = await mountSetup('/setup/2', emptySelection)

    expect(
      wrapper
        .findAll('[data-testid="setup-agent-toggle"]')
        .every((toggle) => toggle.attributes('disabled') !== undefined),
    ).toBe(true)
    expect(
      wrapper
        .findAll('[data-testid="setup-agent-toggle"]')
        .every((toggle) => (toggle.element as HTMLInputElement).checked === false),
    ).toBe(true)
    expect(wrapper.get('[data-testid="setup-no-agents"]').text()).toContain('None of the five agents were found')
    expect(wrapper.get('[data-testid="setup-next"]').attributes('disabled')).toBeUndefined()

    const { wrapper: scanWrapper } = await mountSetup('/setup/4', emptySelection)
    expect(scanWrapper.get('[data-testid="setup-scan-no-agents"]').text()).toContain('No agents are selected')

    await wrapper.get('[data-testid="setup-skip"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/dashboard')
    expect(wrapper.get('[data-testid="dashboard-notice"]').text()).toContain('No agents are selected')
    expect(wrapper.get('[data-testid="dashboard-count-skill"]').text()).toBe('—')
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

    expect(wrapper.get('[data-testid="setup-scan-nothing"]').text()).toContain('Nothing was found')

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
    expect(wrapper.get('[data-testid="setup-title"]').text()).toBe('What Harnspace reads')
  })
})
