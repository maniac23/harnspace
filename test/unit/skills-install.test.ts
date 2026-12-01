// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { copilotVscodeDescriptor } from '../../src/main/adapters/copilot-vscode/descriptor'
import { cursorDescriptor } from '../../src/main/adapters/cursor/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { AppState } from '../../src/shared/ipc/state'
import type { AgentObservation, Installation, ParsedResource, ScanResult } from '../../src/shared/scan'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import {
  installPlan as plan,
  rendererBridge as bridgeNow,
  stubRendererBridge as stubBridge,
} from '../support/renderer-bridge'
import { availabilityOf } from '../support/scan-fixtures'

/**
 * The install flow `skills-ux.md` defines, mounted against the store and a
 * stubbed bridge: the agent is chosen first, main returns the plan, the sheet
 * shows it, a conflict has no execute step, progress is the journal's states,
 * a committed install closes on the newer successful scan, and an expired plan offers
 * Preview again.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor, cursorDescriptor, copilotVscodeDescriptor]

const observation = (agentId: AgentObservation['agentId'], isAvailable = true): AgentObservation => ({
  agentId,
  available: isAvailable,
  kinds: { skill: 'ok', plugin: 'empty', mcp: 'empty' },
  counts: { skill: 0, plugin: 0, mcp: 0 },
})

const installation = (overrides: Partial<Installation> = {}): Installation => ({
  agentId: 'claude-code',
  sourceId: 'skills-native',
  role: 'native',
  kind: 'skill',
  name: 'deploy',
  resourcePath: '~/.claude/skills/deploy',
  resolvedPath: '/fixture/.claude/skills/deploy',
  status: 'detected',
  ...overrides,
})

const resource = (overrides: Partial<ParsedResource> = {}): ParsedResource => ({
  agentId: 'claude-code',
  kind: 'skill',
  sourceId: 'skills-native',
  id: 'deploy',
  name: 'deploy',
  description: 'Ship a release.',
  path: '~/.claude/skills/deploy',
  files: [{ path: '~/.claude/skills/deploy/SKILL.md', size: 320 }],
  frontmatter: { name: 'deploy', description: 'Ship a release.' },
  ...overrides,
})

const scanOf = (overrides: Partial<ScanResult> = {}): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-22T10:00:00.000Z',
  completedAt: '2026-11-22T10:00:01.000Z',
  agents: [observation('claude-code'), observation('codex'), observation('opencode')],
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

const appState = (scan: ScanResult, revision = 1): AppState => ({
  revision,
  appVersion: '0.0.0',
  setupCompleted: true,
  settings: { theme: 'system', agentSelection: ['claude-code', 'codex', 'opencode'] },
  availability: availabilityOf(scan),
  adapters,
  scan,
  lastScanOutcome: scan === null ? null : { kind: 'ok', generation: scan.generation },
  backups: [],
  backupsPruned: 0,
  recoveries: [],
})

const deferred = <T>() => {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

const mounted: VueWrapper[] = []

const mountSkills = async (
  state = appState(scanOf()),
  path = '/skills',
): Promise<{
  wrapper: VueWrapper
  store: ReturnType<typeof useAppStateStore>
  router: ReturnType<typeof createRouter>
}> => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useAppStateStore()
  expect(store.ingest(state)).toBe(true)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()

  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, store, router }
}

const openTargets = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="skills-install"]').trigger('click')
  await flushPromises()
}

const chooseOpencode = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="install-target"][data-agent-id="opencode"]').trigger('click')
  await flushPromises()
}

beforeEach(() => {
  stubBridge()
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
})

describe('the install flow', () => {
  it('offers only writable agents and asks for the target before the folder', async () => {
    const { wrapper } = await mountSkills()
    const bridge = bridgeNow()

    await openTargets(wrapper)

    const targets = wrapper.findAll('[data-testid="install-target"]')
    expect(targets.map((target) => target.attributes('data-agent-id'))).toEqual(['claude-code', 'codex', 'opencode'])
    expect(targets[0]?.text()).toContain('~/.claude/skills')
    expect(targets[1]?.text()).toContain('~/.agents/skills')
    expect(targets[2]?.text()).toContain('~/.config/opencode/skills')
    expect(bridge.writes.previewInstall).not.toHaveBeenCalled()

    await chooseOpencode(wrapper)
    expect(bridge.writes.previewInstall).toHaveBeenCalledWith({ agentId: 'opencode' })
  })

  it('previews a Claude Code install into its own skills folder', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewInstall.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: plan({ agentId: 'claude-code', targetPath: '/fixture/.claude/skills/deploy' }),
      },
    })
    const { wrapper } = await mountSkills()

    await openTargets(wrapper)
    await wrapper.get('[data-testid="install-target"][data-agent-id="claude-code"]').trigger('click')
    await flushPromises()

    expect(bridge.writes.previewInstall).toHaveBeenCalledWith({ agentId: 'claude-code' })
    expect(wrapper.get('[data-testid="install-target-path"]').text()).toBe('~/.claude/skills/deploy')
  })

  it('names the other agents that read the target folder before the write', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewInstall.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: plan({
          agentId: 'codex',
          sourceId: 'skills-native',
          targetPath: '/fixture/.agents/skills/deploy',
          otherReaders: [
            { agentId: 'copilot-vscode', sourceId: 'skills-compat-agents', availability: 'available' },
            { agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'available' },
            { agentId: 'opencode', sourceId: 'skills-compat-agents', availability: 'available' },
          ],
        }),
      },
    })
    const { wrapper } = await mountSkills()

    await openTargets(wrapper)
    await wrapper.get('[data-testid="install-target"][data-agent-id="codex"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="install-target-path"]').text()).toBe('~/.agents/skills/deploy')
    const sentence = wrapper.get('[data-testid="install-readers"]').text()
    expect(sentence).toContain('Copilot in VS Code, Cursor and OpenCode')
    expect(sentence).toContain('each of them')
  })

  it('names a potential reader separately from the agents that read the folder now', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewInstall.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: plan({
          agentId: 'codex',
          sourceId: 'skills-native',
          targetPath: '/fixture/.agents/skills/deploy',
          otherReaders: [{ agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'potential' }],
        }),
      },
    })
    const { wrapper } = await mountSkills()

    await openTargets(wrapper)
    await wrapper.get('[data-testid="install-target"][data-agent-id="codex"]').trigger('click')
    await flushPromises()

    const sentence = wrapper.get('[data-testid="install-readers"]').text()
    expect(sentence).toContain('Cursor would read this folder once it is set up')
    expect(sentence).toContain('the new skill will show up for it then')
  })

  it('closes the agent picker with Esc and leaves the selection alone', async () => {
    const { wrapper, router } = await mountSkills()
    await openTargets(wrapper)
    expect(wrapper.find('[data-testid="install-targets"]').exists()).toBe(true)

    await wrapper.get('[data-testid="skills-install"]').trigger('keydown', { key: 'Escape' })
    await flushPromises()

    expect(wrapper.find('[data-testid="install-targets"]').exists()).toBe(false)
    expect(router.currentRoute.value.fullPath).toBe('/skills')
  })

  it('shows the plan main returned, including the target status as of the last scan', async () => {
    const { wrapper } = await mountSkills()

    await openTargets(wrapper)
    await chooseOpencode(wrapper)

    expect(wrapper.get('[data-testid="install-target-path"]').text()).toBe('~/.config/opencode/skills/deploy')
    expect(wrapper.get('[data-testid="install-contents"]').text()).toBe('2 files · 2 KB')
    expect(wrapper.get('[data-testid="install-target-status"]').text()).toBe('Not installed · as of the last scan')
    expect(wrapper.find('[data-testid="install-confirm"]').exists()).toBe(true)
  })

  it('says an absent skills folder will be created rather than blocking the install', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewInstall.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: plan({
          warnings: [{ code: 'source-parent-absent', message: 'the folder will be created' }],
        }),
      },
    })
    const { wrapper } = await mountSkills()

    await openTargets(wrapper)
    await chooseOpencode(wrapper)

    expect(wrapper.text()).toContain('That agent’s skills folder does not exist yet, so it will be created.')
    expect(wrapper.find('[data-testid="install-confirm"]').exists()).toBe(true)
  })

  it('changes nothing when the picker is dismissed', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewInstall.mockResolvedValueOnce({ ok: true, data: { kind: 'cancelled' } })
    const { wrapper } = await mountSkills()

    await openTargets(wrapper)
    await chooseOpencode(wrapper)

    expect(wrapper.find('[data-testid="write-sheet"]').exists()).toBe(false)
    expect(bridge.writes.execute).not.toHaveBeenCalled()
  })

  it('gives a conflicted plan no execute step, only Cancel and Reveal', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewInstall.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: plan({ conflicts: [{ code: 'target-exists', message: 'the target already exists' }] }),
      },
    })
    const { wrapper } = await mountSkills()

    await openTargets(wrapper)
    await chooseOpencode(wrapper)

    expect(wrapper.find('[data-testid="install-confirm"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="install-cancel"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="install-contents"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="write-sheet"]').text()).toContain('Agent Hub never overwrites a skill.')

    await wrapper.get('[data-testid="install-reveal"]').trigger('click')
    await flushPromises()

    expect(bridge.system.reveal).toHaveBeenCalledWith({
      kind: 'source',
      agentId: 'opencode',
      sourceId: 'skills-native',
    })
    expect(bridge.writes.execute).not.toHaveBeenCalled()
  })

  it('shows the journal’s own steps while running and blocks every dismissal', async () => {
    const bridge = bridgeNow()
    const write = deferred<unknown>()
    bridge.writes.execute.mockReturnValueOnce(write.promise)
    const { wrapper, store } = await mountSkills()

    await openTargets(wrapper)
    await chooseOpencode(wrapper)
    await wrapper.get('[data-testid="install-confirm"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="write-sheet-running"]').exists()).toBe(true)
    expect(store.ingestWriteProgress({ planId: 'plan_1', operation: 'install', state: 'swapped' })).toBe(true)
    await flushPromises()

    const current = wrapper.get('[data-testid="write-step"][data-current="true"]')
    expect(current.attributes('data-step')).toBe('swapped')
    expect(current.text()).toContain('Moving into place')

    await wrapper.get('[data-testid="write-sheet-panel"]').trigger('keydown', { key: 'Escape' })
    await wrapper.get('[data-testid="write-scrim"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="write-sheet"]').exists()).toBe(true)

    write.resolve({ ok: true, data: { status: 'committed', pruned: 0 } })
    await flushPromises()
  })

  it('closes a committed install on the newer successful scan, with Done as the fallback', async () => {
    const { wrapper, store } = await mountSkills()

    await openTargets(wrapper)
    await chooseOpencode(wrapper)
    await wrapper.get('[data-testid="install-confirm"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="install-committed"]').text()).toContain('deploy is now Managed for OpenCode.')

    expect(
      store.ingest(
        appState(
          scanOf({
            generation: 2,
            installations: [installation({ agentId: 'opencode', status: 'managed' })],
          }),
          2,
        ),
      ),
    ).toBe(true)
    await flushPromises()
    expect(wrapper.find('[data-testid="write-sheet"]').exists()).toBe(false)
  })

  it('shows the expired state on plan-stale and reopens the preview from it', async () => {
    const bridge = bridgeNow()
    bridge.writes.execute.mockResolvedValueOnce({ ok: false, error: { code: 'plan-stale' } })
    bridge.writes.previewInstall
      .mockResolvedValueOnce({ ok: true, data: { kind: 'planned', planId: 'plan_1', plan: plan() } })
      .mockResolvedValueOnce({ ok: true, data: { kind: 'cancelled' } })
    const { wrapper } = await mountSkills()

    await openTargets(wrapper)
    await chooseOpencode(wrapper)
    await wrapper.get('[data-testid="install-confirm"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="install-expired"]').text()).toContain('nothing was written')
    await wrapper.get('[data-testid="install-preview-again"]').trigger('click')
    await flushPromises()

    expect(bridge.writes.previewInstall).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="write-sheet"]').exists()).toBe(false)
  })

  it('names the failing step and offers its backup when the write fails', async () => {
    const bridge = bridgeNow()
    bridge.writes.execute.mockResolvedValueOnce({
      ok: true,
      data: { status: 'failed', journalId: 'jrn_1', step: 'verify', backupId: 'bkp_1' },
    })
    const { wrapper } = await mountSkills()

    await openTargets(wrapper)
    await chooseOpencode(wrapper)
    await wrapper.get('[data-testid="install-confirm"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="install-failed"]').text()).toContain('Verifying')
    await wrapper.get('[data-testid="install-reveal-backup"]').trigger('click')
    await flushPromises()
    expect(bridge.system.reveal).toHaveBeenCalledWith({ kind: 'backup', backupId: 'bkp_1' })
  })

  it('closes a committed sheet with Done when the follow-up scan never lands', async () => {
    const { wrapper } = await mountSkills()

    await openTargets(wrapper)
    await chooseOpencode(wrapper)
    await wrapper.get('[data-testid="install-confirm"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="install-done"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="write-sheet"]').exists()).toBe(false)
  })
})

describe('installing an existing skill to another agent', () => {
  const withClaudeInstallation = (): AppState =>
    appState(scanOf({ installations: [installation()], resources: [resource()] }))

  const openActions = async (wrapper: VueWrapper): Promise<void> => {
    await wrapper.get('[data-testid="installation-actions"]').trigger('click')
    await flushPromises()
  }

  const chooseCopy = async (wrapper: VueWrapper, agentId: string): Promise<void> => {
    await wrapper.get('[data-testid="installation-install-from"]').trigger('click')
    await flushPromises()
    await wrapper.get(`[data-testid="installation-target"][data-agent-id="${agentId}"]`).trigger('click')
    await flushPromises()
  }

  it('offers only writable agents without the skill and previews from the Installation itself', async () => {
    const bridge = bridgeNow()
    const { wrapper } = await mountSkills(withClaudeInstallation(), '/skills/deploy')

    await openActions(wrapper)
    expect(wrapper.find('[data-testid="installation-menu"]').exists()).toBe(true)
    await wrapper.get('[data-testid="installation-install-from"]').trigger('click')
    await flushPromises()

    const targets = wrapper.findAll('[data-testid="installation-target"]')
    expect(targets.map((target) => target.attributes('data-agent-id'))).toEqual(['codex', 'opencode'])
    expect(bridge.writes.previewInstall).not.toHaveBeenCalled()

    await wrapper.get('[data-testid="installation-target"][data-agent-id="opencode"]').trigger('click')
    await flushPromises()

    expect(bridge.writes.previewInstall).toHaveBeenCalledWith({
      agentId: 'opencode',
      from: { agentId: 'claude-code', sourceId: 'skills-native', resourceName: 'deploy' },
    })
    expect(wrapper.find('[data-testid="write-sheet"]').exists()).toBe(true)
  })

  it('hides Install to another agent when every writable agent already holds the skill', async () => {
    const state = appState(
      scanOf({
        installations: [
          installation(),
          installation({
            agentId: 'codex',
            sourceId: 'skills-native',
            resourcePath: '~/.agents/skills/deploy',
            resolvedPath: '/fixture/.agents/skills/deploy',
          }),
          installation({
            agentId: 'opencode',
            sourceId: 'skills-native',
            resourcePath: '~/.config/opencode/skills/deploy',
            resolvedPath: '/fixture/.config/opencode/skills/deploy',
          }),
        ],
        resources: [resource()],
      }),
    )
    const { wrapper } = await mountSkills(state, '/skills/deploy')

    await openActions(wrapper)

    expect(wrapper.find('[data-testid="installation-install-from"]').exists()).toBe(false)
  })

  it('previews again from the same Installation after a stale plan', async () => {
    const bridge = bridgeNow()
    bridge.writes.execute.mockResolvedValueOnce({ ok: false, error: { code: 'plan-stale' } })
    const { wrapper } = await mountSkills(withClaudeInstallation(), '/skills/deploy')

    await openActions(wrapper)
    await chooseCopy(wrapper, 'opencode')
    await wrapper.get('[data-testid="install-confirm"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="write-sheet"]').text()).toContain('copies from the same Installation')

    await wrapper.get('[data-testid="install-preview-again"]').trigger('click')
    await flushPromises()

    expect(bridge.writes.previewInstall).toHaveBeenCalledTimes(2)
    expect(bridge.writes.previewInstall).toHaveBeenLastCalledWith({
      agentId: 'opencode',
      from: { agentId: 'claude-code', sourceId: 'skills-native', resourceName: 'deploy' },
    })
  })

  it('says the Installation is gone rather than naming a folder that was never chosen', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewInstall.mockResolvedValueOnce({ ok: false, error: { code: 'not-found' } })
    const { wrapper } = await mountSkills(withClaudeInstallation(), '/skills/deploy')

    await openActions(wrapper)
    await chooseCopy(wrapper, 'opencode')

    expect(wrapper.get('[data-testid="install-refused"]').text()).toContain('gone from the last scan')
    expect(wrapper.get('[data-testid="install-refused"]').text()).not.toContain('pick a folder')
  })

  it('reveals the source Installation when the copy could not read it', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewInstall.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: plan({ conflicts: [{ code: 'source-unreadable', message: 'permission denied' }] }),
      },
    })
    const { wrapper } = await mountSkills(withClaudeInstallation(), '/skills/deploy')

    await openActions(wrapper)
    await chooseCopy(wrapper, 'opencode')
    await wrapper.get('[data-testid="install-reveal"]').trigger('click')
    await flushPromises()

    expect(bridge.system.reveal).toHaveBeenCalledWith({
      kind: 'installation',
      agentId: 'claude-code',
      sourceId: 'skills-native',
      resourceName: 'deploy',
    })
  })
})
