// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { cursorDescriptor } from '../../src/main/adapters/cursor/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import type { AgentId } from '../../src/shared/agents'
import type { AppState } from '../../src/shared/ipc/state'
import type { ScanResult } from '../../src/shared/scan'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { availabilityOf, installation, observation, scanOf } from '../support/scan-fixtures'

/**
 * The Agents screen against the renderer store: availability never turns
 * unknown into unavailable, every kind says what Harnspace may do, and a
 * read-only kind explains itself without disabling its paths or Reveal.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor, cursorDescriptor]

const unverifiedAdapters: readonly AdapterDescriptor[] = adapters.map((adapter) =>
  adapter.agentId === 'cursor'
    ? { ...adapter, verification: { status: 'unverified', note: 'Cursor’s loaded list has not been observed.' } }
    : adapter,
)

const appState = (
  scan: ScanResult | null,
  agentSelection: readonly AgentId[] = adapters.map((adapter) => adapter.agentId),
): AppState => ({
  revision: 1,
  appVersion: '0.0.0',
  setupCompleted: true,
  settings: { theme: 'system', agentSelection: [...agentSelection] },
  availability: availabilityOf(scan),
  adapters,
  scan,
  lastScanOutcome: scan === null ? null : { kind: 'ok', generation: scan.generation },
  backups: [],
  backupsPruned: 0,
  recoveries: [],
})

const appStateWith = (scanState: ScanResult | null, agentAdapters: readonly AdapterDescriptor[]): AppState => ({
  ...appState(scanState),
  adapters: agentAdapters,
})

const calls = { reveal: vi.fn(), startScan: vi.fn() }

interface Mounted {
  readonly wrapper: VueWrapper
  readonly router: Router
}

const mounted: VueWrapper[] = []

const mountAgents = async (state: AppState): Promise<Mounted> => {
  const pinia = createPinia()
  setActivePinia(pinia)
  expect(useAppStateStore().ingest(state)).toBe(true)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/agents')
  await router.isReady()

  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()

  return { wrapper, router }
}

beforeEach(() => {
  calls.reveal.mockReset().mockResolvedValue({ ok: true, data: null })
  calls.startScan.mockReset().mockResolvedValue({ ok: true, data: null })
  vi.stubGlobal('harnspace', { system: { reveal: calls.reveal }, scan: { start: calls.startScan } })
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
})

describe('the Agents screen', () => {
  it('labels available, not available and not scanned yet apart', async () => {
    const { wrapper } = await mountAgents(
      appState(
        scanOf({
          agents: [
            { ...observation('claude-code'), counts: { skill: 2, plugin: 0, mcp: 0 } },
            { ...observation('codex'), available: false },
          ],
        }),
      ),
    )

    const claude = wrapper.get('[data-agent-id="claude-code"]')
    expect(claude.get('[data-testid="agent-availability"]').text()).toBe('Available')
    expect(claude.get('[data-testid="agent-count-skill"]').text()).toBe('2')

    const codex = wrapper.get('[data-agent-id="codex"]')
    expect(codex.get('[data-testid="agent-availability"]').text()).toBe('Not available')
    expect(codex.get('[data-testid="agent-count-skill"]').text()).toBe('0')

    const opencode = wrapper.get('[data-agent-id="opencode"]')
    expect(opencode.get('[data-testid="agent-availability"]').text()).toBe('Not scanned yet')
    expect(opencode.get('[data-testid="agent-availability"]').attributes('title')).toContain(
      'unknown is not unavailable',
    )
    expect(opencode.get('[data-testid="agent-count-skill"]').text()).toBe('—')
  })

  it('states every kind’s capability in a matrix and explains a read-only kind in place', async () => {
    const { wrapper } = await mountAgents(appState(scanOf()))

    for (const card of wrapper.findAll('[data-testid="agent-row"]')) {
      const matrix = card.get('[data-testid="agent-capability-matrix"]')
      expect(matrix.findAll('[data-kind]')).toHaveLength(3)
    }

    const claudeMatrix = wrapper.get('[data-agent-id="claude-code"] [data-testid="agent-capability-matrix"]')
    expect(claudeMatrix.get('[data-kind="skill"]').attributes('data-capability')).toBe('read+write')
    expect(claudeMatrix.get('[data-kind="skill"]').text()).toContain('Read and write')
    expect(claudeMatrix.get('[data-kind="plugin"]').attributes('data-capability')).toBe('read')
    expect(claudeMatrix.get('[data-kind="plugin"]').text()).toContain('Read only')
    expect(claudeMatrix.get('[data-kind="mcp"]').text()).toContain('Read only')

    const claudeSkill = wrapper.get('[data-agent-id="claude-code"] [data-testid="agent-kind-skill"]')
    expect(claudeSkill.text()).not.toContain('Read-only:')

    const claudePlugin = wrapper.get('[data-agent-id="claude-code"] [data-testid="agent-kind-plugin"]')
    expect(claudePlugin.text()).toContain('no write path for plugins')

    const claudeMcp = wrapper.get('[data-agent-id="claude-code"] [data-testid="agent-kind-mcp"]')
    expect(claudeMcp.text()).toContain('no write path for MCP')

    const cursorMatrix = wrapper.get('[data-agent-id="cursor"] [data-testid="agent-capability-matrix"]')
    expect(cursorMatrix.get('[data-kind="skill"]').attributes('data-capability')).toBe('read')

    const installCapability = wrapper.get('[data-agent-id="cursor"] [data-testid="agent-install-capability"]')
    expect(installCapability.text()).toContain('no write path for Cursor’s skills')
    expect(installCapability.text()).toContain('absent from install targets')
    expect(installCapability.text()).toContain('no Remove… option')

    const cursorSkill = wrapper.get('[data-agent-id="cursor"] [data-testid="agent-kind-skill"]')
    expect(cursorSkill.find('[data-testid="agent-reveal"]').exists()).toBe(true)
  })

  it('leaves every verified agent unlabelled, including Cursor', async () => {
    const { wrapper } = await mountAgents(
      appState(
        scanOf({
          agents: [
            observation('claude-code'),
            observation('codex'),
            observation('opencode'),
            { ...observation('cursor'), available: false },
          ],
        }),
      ),
    )

    const cursor = wrapper.get('[data-agent-id="cursor"]')
    expect(cursor.get('[data-testid="agent-availability"]').text()).toBe('Not available')
    expect(cursor.find('[data-testid="agent-verification"]').exists()).toBe(false)
    expect(cursor.find('[data-testid="agent-verification-note"]').exists()).toBe(false)

    const claude = wrapper.get('[data-agent-id="claude-code"]')
    expect(claude.find('[data-testid="agent-verification"]').exists()).toBe(false)
    expect(claude.find('[data-testid="agent-verification-note"]').exists()).toBe(false)
  })

  it('marks an unverified adapter with its note', async () => {
    const { wrapper } = await mountAgents(appStateWith(scanOf(), unverifiedAdapters))

    const cursor = wrapper.get('[data-agent-id="cursor"]')
    expect(cursor.get('[data-testid="agent-verification"]').text()).toBe('Unverified')
    expect(cursor.get('[data-testid="agent-verification"]').attributes('data-verification')).toBe('unverified')
    expect(cursor.get('[data-testid="agent-verification-note"]').text()).toContain('loaded list has not been observed')
  })

  it('lists compatibility sources beside the native one with their roles', async () => {
    const { wrapper } = await mountAgents(appState(scanOf()))

    const cursorSkill = wrapper.get('[data-agent-id="cursor"] [data-testid="agent-kind-skill"]')
    const sources = cursorSkill.findAll('[data-testid="agent-source"]')
    expect(sources.map((source) => source.get('[data-testid="agent-path"]').text())).toEqual([
      '~/.agents/skills',
      '~/.claude/skills',
      '~/.cursor/skills',
    ])
    expect(sources.map((source) => source.text())).toEqual([
      expect.stringContaining('compat'),
      expect.stringContaining('compat'),
      expect.stringContaining('native'),
    ])
  })

  it('points a no-agents state at Settings → Agents and keeps the cards', async () => {
    const { wrapper } = await mountAgents(appState(scanOf(), []))

    const zero = wrapper.get('[data-testid="agents-zero"]')
    expect(zero.attributes('data-zero-state')).toBe('none-selected')
    expect(zero.text()).toContain('No agents are selected')
    expect(zero.get('[data-testid="agents-zero-action"]').attributes('href')).toBe('/settings/agents')

    expect(wrapper.findAll('[data-testid="agent-row"]')).toHaveLength(adapters.length)
    for (const availability of wrapper.findAll('[data-testid="agent-availability"]')) {
      expect(availability.text()).toBe('Not selected')
    }
  })

  it('keeps a degraded kind inside its card and reveals the source that failed', async () => {
    const { wrapper } = await mountAgents(
      appState(
        scanOf({
          problems: [
            {
              code: 'source-unreadable',
              severity: 'kind-unavailable',
              path: '~/.claude/skills',
              message: 'permission denied',
            },
          ],
          agents: [{ ...observation('claude-code'), kinds: { skill: 'unreadable', plugin: 'ok', mcp: 'ok' } }],
        }),
      ),
    )

    const skill = wrapper.get('[data-agent-id="claude-code"] [data-testid="agent-kind-skill"]')
    expect(skill.text()).toContain('Unreadable')
    expect(skill.text()).toContain('Could not read ~/.claude/skills')
    expect(skill.text()).toContain('unknown, not empty')
    expect(skill.find('[data-testid="agent-source-unreadable"]').exists()).toBe(true)

    await skill.get('[data-testid="agent-kind-degraded-reveal"]').trigger('click')
    await flushPromises()
    expect(calls.reveal).toHaveBeenCalledWith({ kind: 'source', agentId: 'claude-code', sourceId: 'skills-native' })
  })

  it('counts Broken installations and keeps their note with the kind', async () => {
    const { wrapper } = await mountAgents(
      appState(
        scanOf({
          agents: [{ ...observation('claude-code'), counts: { skill: 2, plugin: 0, mcp: 0 } }],
          installations: [
            installation({
              name: 'store',
              status: 'broken',
              problem: {
                code: 'missing-manifest',
                severity: 'resource-broken',
                path: '~/.claude/skills/store',
                message: 'ENOENT',
              },
            }),
          ],
        }),
      ),
    )

    const skill = wrapper.get('[data-agent-id="claude-code"] [data-testid="agent-kind-skill"]')
    expect(skill.text()).toContain('1 Broken')
    expect(skill.text()).toContain('store: There is no SKILL.md in this folder; the other one was read.')
  })

  it('shows the no-scan state above cards whose counts are unknown', async () => {
    const { wrapper } = await mountAgents(appState(null))

    const zero = wrapper.get('[data-testid="agents-zero"]')
    expect(zero.attributes('data-zero-state')).toBe('no-scan')
    expect(zero.text()).toContain('No scan has finished yet')
    expect(wrapper.get('[data-testid="agent-count-skill"]').text()).toBe('—')
  })

  it('rescans from the header', async () => {
    const { wrapper } = await mountAgents(appState(scanOf()))

    await wrapper.get('[data-testid="agents-rescan"]').trigger('click')
    await flushPromises()
    expect(calls.startScan).toHaveBeenCalledTimes(1)
  })
})
