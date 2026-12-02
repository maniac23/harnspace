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
import type { AgentObservation, ScanResult } from '../../src/shared/scan'
import App from '../../src/renderer/src/App.vue'
import claudeCodeMark from '../../src/renderer/src/assets/agents/claude-code.svg'
import opencodeMark from '../../src/renderer/src/assets/agents/opencode.svg'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { availabilityOf } from '../support/scan-fixtures'

/**
 * Settings against the renderer store: the theme write, rescan and its
 * conflict, the reset's confirmation, the agent filter and About's Copy
 * diagnostics. The theme's effect on the document is `main.ts`'s and is proved
 * by the packaged boot suite; here the screen's own contract is the write.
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
  agents: AGENT_IDS.map((agentId) => observation(agentId, agentId === 'claude-code' || agentId === 'codex')),
  resources: [],
  installations: [],
  problems: [],
  counters: {
    filesRead: 0,
    sourcesRead: 2,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: 0,
    shadowed: 0,
  },
}

const appState = (overrides: Partial<AppState> = {}): AppState => ({
  revision: 1,
  appVersion: '1.2.3',
  setupCompleted: true,
  settings: { theme: 'system', agentSelection: [...AGENT_IDS] },
  availability: availabilityOf(scan),
  adapters,
  scan,
  lastScanOutcome: scan === null ? null : { kind: 'ok', generation: scan.generation },
  backups: [],
  backupsPruned: 0,
  recoveries: [],
  ...overrides,
})

interface BridgeCalls {
  readonly setSettings: ReturnType<typeof vi.fn>
  readonly startScan: ReturnType<typeof vi.fn>
  readonly resetIndex: ReturnType<typeof vi.fn>
  readonly copySnapshot: ReturnType<typeof vi.fn>
  readonly reveal: ReturnType<typeof vi.fn>
}

const calls: BridgeCalls = {
  setSettings: vi.fn(),
  startScan: vi.fn(),
  resetIndex: vi.fn(),
  copySnapshot: vi.fn(),
  reveal: vi.fn(),
}

const mounted: VueWrapper[] = []

const mountAt = async (path: string, state = appState()): Promise<{ wrapper: VueWrapper; router: Router }> => {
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
  globalThis.localStorage.clear()

  calls.setSettings.mockReset().mockResolvedValue({ ok: true, data: null })
  calls.startScan.mockReset().mockResolvedValue({ ok: true, data: null })
  calls.resetIndex.mockReset().mockResolvedValue({ ok: true, data: null })
  calls.copySnapshot.mockReset().mockResolvedValue({ ok: true, data: null })
  calls.reveal.mockReset().mockResolvedValue({ ok: true, data: null })

  vi.stubGlobal('harnspace', {
    app: { resetIndex: calls.resetIndex },
    settings: { set: calls.setSettings },
    scan: { start: calls.startScan },
    diagnostics: { copySnapshot: calls.copySnapshot },
    system: { reveal: calls.reveal },
  })
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
})

describe('Settings → General', () => {
  it('redirects /settings to the General screen with theme, rescan and reset', async () => {
    const { wrapper, router } = await mountAt('/settings')

    expect(router.currentRoute.value.fullPath).toBe('/settings/general')
    expect(wrapper.get('[data-testid="settings-general"]')).toBeDefined()
    expect(wrapper.get('[data-testid="settings-theme"]').findAll('button[role="radio"]')).toHaveLength(3)
    expect(wrapper.get('[data-testid="settings-theme"]').find('select').exists()).toBe(false)
    expect(wrapper.get('[data-testid="settings-rescan"]').text()).toContain('Rescan')
    expect(wrapper.get('[data-testid="settings-reset"]').text()).toContain('Reset index')
  })

  it('insets the divided list without restating side padding at the call site', async () => {
    const { wrapper } = await mountAt('/settings/general')

    const list = wrapper.get('.divide-y')
    expect(list.classes()).toContain('divide-border')
    expect(list.classes()).not.toContain('px-5')
    expect(list.element.parentElement?.classList.contains('px-5')).toBe(true)
    expect(list.element.parentElement?.classList.contains('p-5')).toBe(false)
  })

  it('orders the Settings nav and marks the current section', async () => {
    const { wrapper } = await mountAt('/settings/general')

    const links = wrapper.findAll('[data-testid="settings-nav-link"]')
    expect(links.map((link) => link.attributes('data-section'))).toEqual(['general', 'agents', 'backups', 'about'])
    expect(wrapper.findAll('nav[aria-label="Settings"] a')).toHaveLength(4)
    expect(links[0]?.attributes('aria-current')).toBe('page')
    expect(links[0]?.classes()).toContain('bg-accent-tint')
    expect(links[0]?.classes()).toContain('text-base-medium')
  })

  it('reveals the shared skills folder in Finder', async () => {
    const { wrapper } = await mountAt('/settings/general')

    await wrapper.get('[data-testid="settings-reveal-skills"]').trigger('click')
    await flushPromises()

    expect(calls.reveal).toHaveBeenCalledWith({ kind: 'source', agentId: 'codex', sourceId: 'skills-native' })
  })

  it('writes the theme and reflects the pushed choice', async () => {
    const { wrapper, router } = await mountAt('/settings/general')
    const store = useAppStateStore()

    await wrapper.get('[data-testid="settings-theme"] button[aria-label="Dark"]').trigger('click')
    await flushPromises()

    expect(calls.setSettings).toHaveBeenCalledWith({ theme: 'dark' })
    expect(router.currentRoute.value.fullPath).toBe('/settings/general')

    store.ingest(appState({ revision: 2, settings: { theme: 'dark', agentSelection: [...AGENT_IDS] } }))
    await flushPromises()

    expect(wrapper.get('[data-testid="settings-theme"] button[aria-label="Dark"]').attributes('aria-checked')).toBe(
      'true',
    )
  })

  it('restores the pushed theme when the write is refused', async () => {
    calls.setSettings.mockResolvedValue({ ok: false, error: { code: 'internal' } })
    const { wrapper } = await mountAt('/settings/general')

    await wrapper.get('[data-testid="settings-theme"] button[aria-label="Dark"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="settings-theme-error"]').text()).toContain('could not be saved')
    expect(wrapper.get('[data-testid="settings-theme"] button[aria-label="System"]').attributes('aria-checked')).toBe(
      'true',
    )
    expect(wrapper.get('[data-testid="settings-theme"] button[aria-label="Dark"]').attributes('aria-checked')).toBe(
      'false',
    )
  })

  it('rescans from Settings and explains a refusal while a write or scan runs', async () => {
    const { wrapper } = await mountAt('/settings/general')

    await wrapper.get('[data-testid="settings-rescan"]').trigger('click')
    await flushPromises()
    expect(calls.startScan).toHaveBeenCalledTimes(1)

    calls.startScan.mockResolvedValue({ ok: false, error: { code: 'conflict' } })
    await wrapper.get('[data-testid="settings-rescan"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="settings-rescan-error"]').text()).toContain(
      'A scan or a write is already running',
    )
  })

  it('asks before resetting the index, then reports the rebuild', async () => {
    const { wrapper } = await mountAt('/settings/general')
    const store = useAppStateStore()

    // A reset supersedes a running pass rather than being refused, so a scan in
    // flight must not disable the button (`ipc.md`, Reset).
    store.ingestProgress({ generation: 2, agentId: 'codex', sourceId: 'skills-native', index: 1, total: 3 })
    await flushPromises()
    expect(wrapper.get('[data-testid="settings-reset"]').attributes('disabled')).toBeUndefined()

    await wrapper.get('[data-testid="settings-reset"]').trigger('click')
    await flushPromises()

    expect(calls.resetIndex).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="settings-reset-confirm-copy"]').text()).toContain(
      'Managed records, backups and settings are untouched',
    )

    await wrapper.get('[data-testid="settings-reset-cancel"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="settings-reset-confirm"]').exists()).toBe(false)

    await wrapper.get('[data-testid="settings-reset"]').trigger('click')
    await wrapper.get('[data-testid="settings-reset-confirm"]').trigger('click')
    await flushPromises()

    expect(calls.resetIndex).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="settings-reset-done"]').text()).toContain('Managed records and backups were kept')
  })
})

describe('Settings → restore control', () => {
  const SETTINGS_PATHS = ['/settings/general', '/settings/agents', '/settings/backups', '/settings/about'] as const

  it.each(SETTINGS_PATHS)('anchors exactly one restore control to the tab row on %s', async (path) => {
    const { wrapper } = await mountAt(path)

    expect(wrapper.find('[aria-label="Show sidebar"]').exists()).toBe(false)

    await wrapper.get('[aria-label="Hide sidebar"]').trigger('click')
    await flushPromises()

    const nav = wrapper.get('nav[aria-label="Settings"]')
    const restore = nav.get('[aria-label="Show sidebar"]')
    expect(wrapper.findAll('[aria-label="Show sidebar"]')).toHaveLength(1)
    expect(nav.element.firstElementChild).toBe(restore.element)
    expect(wrapper.get('header').find('[aria-label="Show sidebar"]').exists()).toBe(false)
    // No empty breadcrumb line either: the title keeps its open-state rhythm.
    expect(wrapper.get('header').find('nav').exists()).toBe(false)

    await restore.trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="app-sidebar"]').classes()).toContain('w-sidebar')
    expect(wrapper.find('[aria-label="Show sidebar"]').exists()).toBe(false)
  })
})

describe('Settings → Agents', () => {
  it('leads every row with the agent’s own mark at glyph size, leaving the toggle alone', async () => {
    const { wrapper } = await mountAt('/settings/agents')

    const claude = wrapper.get('[data-testid="settings-agent-row"][data-agent-id="claude-code"]')
    expect(claude.findAll('img')).toHaveLength(1)
    expect(claude.get('img').attributes('src')).toBe(claudeCodeMark)
    expect(claude.get('img').attributes('style')).toContain('width: 16px')
    expect(claude.get('img').attributes('style')).toContain('height: 16px')

    const codex = wrapper.get('[data-testid="settings-agent-row"][data-agent-id="codex"]')
    expect(codex.findAll('img')).toHaveLength(1)
    expect(codex.get('img').attributes('style')).toContain('width: 16px')

    // The OpenCode chip is full bleed, so AgentMark paints it two points smaller.
    const opencode = wrapper.get('[data-testid="settings-agent-row"][data-agent-id="opencode"]')
    expect(opencode.findAll('img')).toHaveLength(1)
    expect(opencode.get('img').attributes('src')).toBe(opencodeMark)
    expect(opencode.get('img').attributes('style')).toContain('width: 14px')

    expect(claude.findAll('[data-testid="settings-agent-toggle"]')).toHaveLength(1)
    expect((claude.get('[data-testid="settings-agent-toggle"]').element as HTMLInputElement).checked).toBe(true)
    expect(claude.get('[data-testid="settings-agent-toggle"]').attributes('aria-label')).toBe('Scan Claude Code')
  })

  it('insets the divided agent list without restating side padding at the call site', async () => {
    const { wrapper } = await mountAt('/settings/agents')

    const list = wrapper.get('.divide-y')
    expect(list.classes()).toContain('divide-border')
    expect(list.classes()).not.toContain('px-5')
    expect(list.element.parentElement?.classList.contains('px-5')).toBe(true)
    expect(list.element.parentElement?.classList.contains('p-5')).toBe(false)
  })

  it('writes the selection and lets a selected-but-unavailable agent be deselected', async () => {
    const { wrapper } = await mountAt('/settings/agents')
    const store = useAppStateStore()

    const copilot = wrapper.get('[data-agent-id="copilot-vscode"]')
    expect((copilot.get('[data-testid="settings-agent-toggle"]').element as HTMLInputElement).checked).toBe(true)
    expect(copilot.get('[data-testid="settings-agent-toggle"]').attributes('disabled')).toBeUndefined()
    expect(copilot.get('[data-testid="settings-agent-availability"]').text()).toBe('Not available')

    const codex = wrapper.get('[data-agent-id="codex"]')
    expect((codex.get('[data-testid="settings-agent-toggle"]').element as HTMLInputElement).checked).toBe(true)

    await codex.get('[data-testid="settings-agent-toggle"]').setValue(false)
    await flushPromises()

    expect(calls.setSettings).toHaveBeenCalledWith({
      agentSelection: ['claude-code', 'opencode', 'cursor', 'copilot-vscode'],
    })

    store.ingest(
      appState({
        revision: 2,
        settings: { theme: 'system', agentSelection: ['claude-code', 'opencode', 'cursor', 'copilot-vscode'] },
      }),
    )
    await flushPromises()

    expect((codex.get('[data-testid="settings-agent-toggle"]').element as HTMLInputElement).checked).toBe(false)

    // Deselected and unavailable: there is nothing to read, so it cannot be
    // re-enabled without the agent being found.
    store.ingest(
      appState({
        revision: 3,
        settings: { theme: 'system', agentSelection: ['claude-code', 'opencode', 'cursor'] },
      }),
    )
    await flushPromises()

    expect(copilot.get('[data-testid="settings-agent-toggle"]').attributes('disabled')).toBeDefined()
  })

  it('says a selection change is a filter that needs no restart', async () => {
    const { wrapper } = await mountAt('/settings/agents')

    expect(wrapper.text()).toContain('without a restart')
    expect(wrapper.text()).toContain('never read')
  })

  it('announces the rescan while a selection change is read', async () => {
    const { wrapper } = await mountAt('/settings/agents')
    const store = useAppStateStore()

    store.ingestProgress({ generation: 2, agentId: 'codex', sourceId: 'skills-native', index: 1, total: 3 })
    await flushPromises()

    const status = wrapper.get('[data-testid="settings-agents-scanning"]')
    expect(status.attributes('role')).toBe('status')
    expect(status.text()).toContain('Reading the new selection now')
  })

  it('says where an empty selection is fixed', async () => {
    const { wrapper } = await mountAt(
      '/settings/agents',
      appState({ settings: { theme: 'system', agentSelection: [] } }),
    )

    expect(wrapper.get('[data-testid="settings-no-agents"]').text()).toContain('No agents are selected')
    expect(wrapper.get('[data-testid="settings-no-agents"]').text()).toContain('Select at least one agent below')
  })

  it('names the agents whose skills are read-only', async () => {
    const { wrapper } = await mountAt('/settings/agents')

    const notice = wrapper.get('[data-testid="settings-read-only"]').text()
    expect(notice).toContain('Read-only agents')
    expect(notice).toContain('Cursor')
    expect(notice).toContain('Copilot')
    expect(notice).toContain('never changes them')
  })
})

describe('Settings → About', () => {
  it('shows the version and licence beside Run setup again and Copy diagnostics', async () => {
    const { wrapper } = await mountAt('/settings/about')

    expect(wrapper.get('[data-testid="about-version"]').text()).toBe('1.2.3')
    expect(wrapper.get('[data-testid="about-licence"]').text()).toBe('MIT licence · © 2026 Mikhail Tukai')
    expect(wrapper.get('[data-testid="about-run-setup"]').text()).toContain('Run setup again')
    expect(wrapper.get('[data-testid="about-copy-diagnostics"]').text()).toContain('Copy diagnostics')
  })

  it('insets the divided list without restating side padding at the call site', async () => {
    const { wrapper } = await mountAt('/settings/about')

    const list = wrapper.get('.divide-y')
    expect(list.classes()).toContain('divide-border')
    expect(list.classes()).not.toContain('px-5')
    expect(list.element.parentElement?.classList.contains('px-5')).toBe(true)
    expect(list.element.parentElement?.classList.contains('p-5')).toBe(false)
  })

  it('copies diagnostics and confirms on the clipboard write', async () => {
    const { wrapper } = await mountAt('/settings/about')

    await wrapper.get('[data-testid="about-copy-diagnostics"]').trigger('click')
    await flushPromises()

    expect(calls.copySnapshot).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="about-copy-feedback"]').text()).toContain('Copied to the clipboard')
  })

  it('reports a failed copy without inventing a message from the bridge', async () => {
    calls.copySnapshot.mockResolvedValue({ ok: false, error: { code: 'internal' } })
    const { wrapper } = await mountAt('/settings/about')

    await wrapper.get('[data-testid="about-copy-diagnostics"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="about-copy-error"]').text()).toContain('Diagnostics could not be copied')
  })

  it('offers no export, import, custom path or retention control', async () => {
    const { wrapper } = await mountAt('/settings/about')
    const text = wrapper.text().toLowerCase()

    expect(text).not.toContain('export')
    expect(text).not.toContain('import')
    expect(text).not.toContain('custom path')
    expect(text).not.toContain('retention')
  })
})
