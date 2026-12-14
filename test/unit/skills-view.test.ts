// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import type { AgentId } from '../../src/shared/agents'
import type { HomePath, Problem, ResourceFile, ScanResult } from '../../src/shared/scan'
import App from '../../src/renderer/src/App.vue'
import claudeCodeMark from '../../src/renderer/src/assets/agents/claude-code.svg'
import opencodeMark from '../../src/renderer/src/assets/agents/opencode.svg'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { SIDEBAR_RAIL_STORAGE_KEY } from '../../src/renderer/src/stores/sidebar'
import { appState, installation, resource, scanOf } from '../support/scan-fixtures'

/**
 * The browse half of `docs/product/skills-ux.md`'s interaction list, mounted
 * against the renderer store. The store is fed one pushed state; no channel is
 * mocked, because the section must not need one.
 */

const brokenProblem: Problem = {
  code: 'missing-required-field',
  severity: 'resource-broken',
  path: '~/.claude/skills/release-notes/SKILL.md',
  message: 'description is required, and this SKILL.md has none',
}

const files = (directory: HomePath, count: number): ResourceFile[] =>
  Array.from({ length: count }, (_, index) => ({
    path: `${directory}/file-${String(index + 1).padStart(3, '0')}.md`,
    size: 1024 + index,
  }))

const baseScan = (): ScanResult =>
  scanOf({
    resources: [
      resource(),
      resource({
        name: 'Review',
        id: 'review',
        path: '~/.claude/skills/review',
        description: 'Review a diff.',
        files: [{ path: '~/.claude/skills/review/SKILL.md', size: 128 }],
        frontmatter: { name: 'Review' },
      }),
      resource({
        name: 'release-notes',
        id: 'release-notes',
        path: '~/.claude/skills/release-notes',
        description: undefined,
        frontmatter: { name: 'release-notes', version: '0.9.0' },
        files: [{ path: '~/.claude/skills/release-notes/SKILL.md', size: 64 }],
      }),
      resource({
        name: 'deploy / staging',
        id: 'deploy-staging',
        path: '~/.agents/skills/deploy-staging',
        description: 'A staging-only variant kept beside the main deploy skill, with a longer description.',
        files: [{ path: '~/.agents/skills/deploy-staging/SKILL.md', size: 64 }],
        frontmatter: { name: 'deploy / staging' },
      }),
      resource({
        agentId: 'opencode',
        sourceId: 'skills-native',
        id: 'figma-to-code',
        name: 'figma-to-code',
        path: '~/.config/opencode/skills/figma-to-code',
        description: 'Generates a Vue component from a Figma frame.',
        files: files('~/.config/opencode/skills/figma-to-code', 140),
        frontmatter: { name: 'figma-to-code' },
      }),
    ],
    installations: [
      installation({
        status: 'managed',
        managed: { installedAt: '2026-11-12T09:14:00.000Z', origin: '/src/deploy' },
      }),
      installation({
        name: 'Review',
        resourcePath: '~/.claude/skills/review',
        resolvedPath: '/fixture/.claude/skills/review',
      }),
      installation({
        name: 'release-notes',
        resourcePath: '~/.claude/skills/release-notes',
        resolvedPath: '/fixture/.claude/skills/release-notes',
        status: 'broken',
        problem: brokenProblem,
      }),
      installation({
        agentId: 'codex',
        sourceId: 'skills-native',
        name: 'deploy / staging',
        resourcePath: '~/.agents/skills/deploy-staging',
        resolvedPath: '/fixture/.agents/skills/deploy-staging',
      }),
      installation({
        agentId: 'opencode',
        sourceId: 'skills-native',
        name: 'figma-to-code',
        resourcePath: '~/.config/opencode/skills/figma-to-code',
        resolvedPath: '/fixture/.config/opencode/skills/figma-to-code',
      }),
    ],
  })

interface Mounted {
  readonly wrapper: VueWrapper
  readonly router: Router
}

const mounted: VueWrapper[] = []

const mountSkills = async (scan: ScanResult, path = '/skills', agentSelection?: AgentId[]): Promise<Mounted> => {
  const pinia = createPinia()
  setActivePinia(pinia)
  // Seeded through the store's validating door, exactly as a push would be.
  expect(useAppStateStore().ingest(appState(scan, agentSelection))).toBe(true)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()

  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()

  return { wrapper, router }
}

const keydown = (target: EventTarget, key: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
}

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  globalThis.localStorage.clear()
})

describe('the Skills split view', () => {
  it('shows a placeholder at /skills and never auto-selects', async () => {
    const { wrapper, router } = await mountSkills(baseScan())

    expect(router.currentRoute.value.fullPath).toBe('/skills')
    expect(wrapper.find('[data-testid="skills-placeholder"]').text()).toContain('No skill selected')
    expect(wrapper.find('[data-testid="skill-detail"]').exists()).toBe(false)
    expect(wrapper.findAll('[role="option"][aria-selected="true"]')).toHaveLength(0)
  })

  it('filters case-insensitively over name and description on every keystroke', async () => {
    const { wrapper } = await mountSkills(baseScan())
    const filter = wrapper.get('[data-testid="skills-filter"]')

    await filter.setValue('DEPLOY')
    expect(wrapper.findAll('[data-testid="skill-row"]').map((row) => row.attributes('data-skill-key'))).toEqual([
      'deploy',
      'deploy / staging',
    ])

    await filter.setValue('staging-only')
    expect(wrapper.findAll('[data-testid="skill-row"]').map((row) => row.attributes('data-skill-key'))).toEqual([
      'deploy / staging',
    ])

    await filter.setValue('review a diff')
    expect(wrapper.findAll('[data-testid="skill-row"]').map((row) => row.attributes('data-skill-key'))).toEqual([
      'review',
    ])
  })

  it('counts the skills and narrows them with the status chips without moving the route', async () => {
    const { wrapper, router } = await mountSkills(baseScan(), '/skills/review')

    expect(wrapper.get('[data-testid="skills-count"]').text()).toBe('5 skills')
    expect(wrapper.get('[data-facet="all"]').text()).toContain('5')
    expect(wrapper.get('[data-facet="managed"]').text()).toContain('1')
    expect(wrapper.get('[data-facet="detected"]').text()).toContain('3')
    expect(wrapper.get('[data-facet="issues"]').text()).toContain('1')
    expect(wrapper.get('[data-facet="all"]').attributes('aria-pressed')).toBe('true')

    await wrapper.get('[data-facet="managed"]').trigger('click')

    expect(wrapper.findAll('[data-testid="skill-row"]').map((row) => row.attributes('data-skill-key'))).toEqual([
      'deploy',
    ])
    expect(wrapper.get('[data-facet="managed"]').attributes('aria-pressed')).toBe('true')
    expect(router.currentRoute.value.fullPath).toBe('/skills/review')
    expect(wrapper.get('[data-testid="skill-detail-name"]').text()).toBe('Review')

    await wrapper.get('[data-facet="issues"]').trigger('click')

    expect(wrapper.findAll('[data-testid="skill-row"]').map((row) => row.attributes('data-skill-key'))).toEqual([
      'release-notes',
    ])
  })

  it('composes the chips with the search and says which filter found nothing', async () => {
    const { wrapper } = await mountSkills(baseScan())

    await wrapper.get('[data-testid="skills-filter"]').setValue('review')
    expect(wrapper.get('[data-facet="managed"]').text()).toContain('0')

    await wrapper.get('[data-facet="managed"]').trigger('click')
    expect(wrapper.get('[data-testid="skills-no-match"]').text()).toContain('No skills match “review”.')
    expect(wrapper.get('[data-testid="skills-clear-filter"]').text()).toBe('Clear the filter')

    await wrapper.get('[data-testid="skills-clear-filter"]').trigger('click')

    expect((wrapper.get('[data-testid="skills-filter"]').element as HTMLInputElement).value).toBe('')
    expect(wrapper.get('[data-facet="all"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('[data-testid="skill-row"]')).toHaveLength(5)
  })

  it('explains a chip with no rows and shows all from it', async () => {
    const scan = baseScan()
    scan.resources = [resource()]
    scan.installations = [installation()]
    const { wrapper } = await mountSkills(scan)

    expect(wrapper.get('[data-testid="skills-count"]').text()).toBe('1 skill')

    await wrapper.get('[data-facet="managed"]').trigger('click')

    expect(wrapper.get('[data-testid="skills-no-match"]').text()).toContain('No managed skills.')
    expect(wrapper.get('[data-testid="skills-clear-filter"]').text()).toBe('Show all')

    await wrapper.get('[data-testid="skills-clear-filter"]').trigger('click')

    expect(wrapper.findAll('[data-testid="skill-row"]')).toHaveLength(1)
    expect(wrapper.get('[data-facet="all"]').attributes('aria-pressed')).toBe('true')
  })

  it('clears the search and the status chip together on Esc', async () => {
    const { wrapper } = await mountSkills(baseScan())
    const filter = wrapper.get('[data-testid="skills-filter"]')

    await filter.setValue('deploy')
    await wrapper.get('[data-facet="managed"]').trigger('click')
    expect(wrapper.findAll('[data-testid="skill-row"]')).toHaveLength(1)

    keydown(filter.element, 'Escape')
    await flushPromises()

    expect((filter.element as HTMLInputElement).value).toBe('')
    expect(wrapper.get('[data-facet="all"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('[data-testid="skill-row"]')).toHaveLength(5)
  })

  it('disables Install and explains that no agent is selected', async () => {
    const { wrapper } = await mountSkills(baseScan(), '/skills', [])
    const button = wrapper.get('[data-testid="skills-install"]')

    expect(button.attributes('disabled')).toBeDefined()
    expect(button.attributes('title')).toContain('Select at least one agent')
  })

  it('opens the Install picker on its first target and returns focus to the button on Esc', async () => {
    const { wrapper } = await mountSkills(baseScan(), '/skills')
    const trigger = wrapper.get('[data-testid="skills-install"]')

    await trigger.trigger('click')
    await flushPromises()

    const picker = wrapper.get('[data-testid="install-targets"]')
    const items = picker.findAll('[role="menuitem"]')
    expect(items.length).toBeGreaterThan(1)
    expect(document.activeElement).toBe(items[0]?.element)

    keydown(picker.element, 'ArrowDown')
    expect(document.activeElement).toBe(items[1]?.element)

    keydown(document, 'Escape')
    await flushPromises()

    expect(wrapper.find('[data-testid="install-targets"]').exists()).toBe(false)
    expect(document.activeElement).toBe(trigger.element)
  })

  it('says the query is empty rather than the section, and clears the filter from the row', async () => {
    const { wrapper } = await mountSkills(baseScan())

    await wrapper.get('[data-testid="skills-filter"]').setValue('nothing-matches')
    expect(wrapper.find('[data-testid="skills-no-match"]').text()).toContain('No skills match “nothing-matches”')
    expect(wrapper.find('[data-testid="skills-empty"]').exists()).toBe(false)

    await wrapper.get('[data-testid="skills-clear-filter"]').trigger('click')
    expect((wrapper.get('[data-testid="skills-filter"]').element as HTMLInputElement).value).toBe('')
    expect(wrapper.findAll('[data-testid="skill-row"]')).toHaveLength(5)
  })

  it('keeps the detail pane and the route when the filter hides the selected skill', async () => {
    const { wrapper, router } = await mountSkills(baseScan(), '/skills/deploy')

    await wrapper.get('[data-testid="skills-filter"]').setValue('no-such-skill')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/skills/deploy')
    expect(wrapper.find('[data-testid="skill-detail-name"]').text()).toBe('deploy')
    expect(wrapper.findAll('[data-testid="skill-row"]')).toHaveLength(0)
  })

  it('moves the selection with the arrow keys, replacing history and starting at the first row', async () => {
    const { wrapper, router } = await mountSkills(baseScan())
    const list = wrapper.get('[data-testid="skills-list"]')
    const replace = vi.spyOn(router, 'replace')
    const push = vi.spyOn(router, 'push')

    ;(list.element as HTMLElement).focus()
    keydown(list.element, 'ArrowDown')
    await flushPromises()

    expect(router.currentRoute.value.params.name).toBe('deploy')
    expect(replace).toHaveBeenCalledTimes(1)
    expect(push).not.toHaveBeenCalled()

    keydown(list.element, 'ArrowDown')
    await flushPromises()

    expect(router.currentRoute.value.params.name).toBe('deploy / staging')
    expect(replace).toHaveBeenCalledTimes(2)
    expect(push).not.toHaveBeenCalled()
  })

  it('focuses and selects the filter with ⌘F, and Esc clears it before the selection', async () => {
    const { wrapper, router } = await mountSkills(baseScan(), '/skills/deploy')
    const filter = wrapper.get('[data-testid="skills-filter"]')
    const input = filter.element as HTMLInputElement
    await filter.setValue('deploy')

    keydown(document.body, 'f', { metaKey: true })
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe('deploy'.length)

    keydown(input, 'Escape')
    await flushPromises()

    expect(input.value).toBe('')
    expect(document.activeElement).not.toBe(input)
    expect(router.currentRoute.value.fullPath).toBe('/skills/deploy')

    keydown(wrapper.get('[data-testid="skills-list"]').element, 'Escape')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/skills')
  })

  it('moves focus to the detail pane on Return from the list', async () => {
    const { wrapper } = await mountSkills(baseScan(), '/skills/deploy')
    const list = wrapper.get('[data-testid="skills-list"]')
    ;(list.element as HTMLElement).focus()

    keydown(list.element, 'Enter')
    await flushPromises()

    expect(document.activeElement).toBe(wrapper.get('[data-testid="skills-detail-pane"]').element)
  })

  it('leaves arrow keys to the detail pane while it is focused', async () => {
    const { wrapper, router } = await mountSkills(baseScan(), '/skills/review')
    const detail = wrapper.get('[data-testid="skills-detail-pane"]')
    ;(detail.element as HTMLElement).focus()

    keydown(detail.element, 'ArrowDown')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/skills/review')
    expect(document.activeElement).toBe(detail.element)
  })

  it('shows the unreadable-source strip whenever a selected source failed, and never otherwise', async () => {
    const ready = await mountSkills(baseScan())
    expect(ready.wrapper.find('[data-testid="skills-source-warning"]').exists()).toBe(false)
    ready.wrapper.unmount()

    const unreadable = baseScan()
    unreadable.agents = unreadable.agents.map((agent) =>
      agent.agentId === 'codex' ? { ...agent, kinds: { ...agent.kinds, skill: 'unreadable' } } : agent,
    )
    const { wrapper } = await mountSkills(unreadable)

    expect(wrapper.get('[data-testid="skills-source-warning"]').text()).toContain(
      'Codex’s skills folder could not be read',
    )
    const reveal = wrapper.get('[data-testid="skills-source-warning"] button')
    expect(reveal.attributes('aria-label')).toMatch(/^Reveal .+ for Codex in Finder$/)
  })

  it('renders the header, every Installation with its caption and the Skill details', async () => {
    const scan = baseScan()
    scan.resources = [
      resource({
        treeHash: 'sha256:same',
        frontmatter: { name: 'deploy', description: 'Ship a release.', version: '1.4.0' },
      }),
      resource({
        agentId: 'opencode',
        sourceId: 'skills-native',
        path: '~/.config/opencode/skills/deploy',
        files: [{ path: '~/.config/opencode/skills/deploy/SKILL.md', size: 320 }],
        treeHash: 'sha256:same',
      }),
      ...scan.resources.slice(1),
    ]
    scan.installations = [
      installation({
        status: 'managed',
        managed: { installedAt: '2026-11-12T09:14:00.000Z', origin: '/src/deploy' },
      }),
      installation({
        agentId: 'codex',
        sourceId: 'skills-compat-claude',
        role: 'compat',
        shadowedBy: 'skills-native',
      }),
      installation({
        agentId: 'opencode',
        sourceId: 'skills-native',
        resourcePath: '~/.config/opencode/skills/deploy',
        resolvedPath: '/fixture/.config/opencode/skills/deploy',
      }),
      ...scan.installations.slice(1),
    ]

    const { wrapper } = await mountSkills(scan, '/skills/deploy')

    const detail = wrapper.get('[data-testid="skill-detail"]')
    expect(wrapper.get('[data-testid="skill-detail-name"]').text()).toBe('deploy')
    expect(detail.text()).toContain('Skill · Claude Code')
    expect(wrapper.get('[data-testid="skill-detail-description"]').text()).toBe('Ship a release.')
    expect(wrapper.get('[data-testid="skill-agents"]').attributes('aria-label')).toBe(
      'Detected for Claude Code, OpenCode',
    )
    expect(wrapper.get('[data-testid="skill-installation-count"]').text()).toBe('2 installations')

    const health = wrapper.get('[data-testid="skill-detail"] [data-testid="skill-status"]')
    expect(health.attributes('data-status')).toBe('healthy')
    expect(health.text()).toBe('Healthy')

    expect(wrapper.findAll('[data-testid="installation"]')).toHaveLength(3)
    const tiles = wrapper.findAll('[data-testid="installation"] > div:first-child')
    expect(tiles).toHaveLength(3)
    expect(tiles[0]?.get('img').attributes('src')).toBe(claudeCodeMark)
    expect(tiles[0]?.classes()).toContain('size-8')
    expect(tiles[2]?.get('img').attributes('src')).toBe(opencodeMark)
    expect(tiles[2]?.get('img').attributes('style')).toContain('width: 14px')
    for (const tile of tiles) {
      expect(tile.find('img').exists()).toBe(true)
      expect(tile.find('svg').exists()).toBe(false)
    }
    expect(
      wrapper
        .findAll('[data-testid="installation-status"] [data-status]')
        .map((chip) => chip.attributes('data-status')),
    ).toEqual(['managed', 'detected', 'detected'])
    expect(wrapper.get('[data-testid="installation-caption-shadowed"]').text()).toBe(
      'Not loaded — a later source holds this name',
    )
    expect(wrapper.get('[data-testid="installation-caption-identical"]').text()).toBe(
      'Identical to the Claude Code copy',
    )
    expect(wrapper.get('[data-testid="installation-caption-origin"]').text()).toContain('Installed from')
    expect(wrapper.get('[data-testid="installation-caption-origin"]').text()).toContain('/src/deploy')
    expect(wrapper.get('[data-testid="installation-caption-origin"]').text()).toContain('12 Nov 2026')

    expect(wrapper.get('[data-testid="skill-last-modified"]').text()).toBe('21 Nov 2026')
    expect(wrapper.get('[data-testid="skill-installed-in"]').text()).toBe('2 agents')
    expect(wrapper.find('[data-testid="skill-files"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="skill-frontmatter"]').exists()).toBe(false)
  })

  it('shows one source read by several agents as one Skill with several Installations', async () => {
    const scan = baseScan()
    const sharedPath = '~/.agents/skills/deploy'
    scan.resources.push(
      resource({
        agentId: 'opencode',
        sourceId: 'skills-shared',
        name: 'deploy',
        path: sharedPath,
        description: 'Ship a release.',
        files: [{ path: `${sharedPath}/SKILL.md`, size: 320 }],
      }),
    )
    scan.installations = [
      installation({
        sourceId: 'skills-shared',
        resourcePath: sharedPath,
        resolvedPath: '/fixture/.agents/skills/deploy',
      }),
      installation({
        agentId: 'opencode',
        sourceId: 'skills-shared',
        resourcePath: sharedPath,
        resolvedPath: '/fixture/.agents/skills/deploy',
      }),
    ]

    const { wrapper } = await mountSkills(scan, '/skills/deploy')

    expect(wrapper.get('[data-testid="skill-detail-name"]').text()).toBe('deploy')
    expect(wrapper.findAll('[data-testid="installation"]')).toHaveLength(2)
    expect(wrapper.get('[data-testid="skill-installation-count"]').text()).toBe('2 installations')
    expect(wrapper.get('[data-testid="skill-installed-in"]').text()).toBe('2 agents')
  })

  it('names the copy that takes precedence on a shadowed Installation card', async () => {
    const scan = baseScan()
    scan.resources.push(
      resource({
        agentId: 'codex',
        sourceId: 'skills-native',
        path: '~/.agents/skills/deploy',
        files: [{ path: '~/.agents/skills/deploy/SKILL.md', size: 320 }],
      }),
    )
    scan.installations.push(
      installation({
        agentId: 'codex',
        sourceId: 'skills-native',
        resourcePath: '~/.agents/skills/deploy',
        resolvedPath: '/fixture/.agents/skills/deploy',
      }),
      installation({
        agentId: 'codex',
        sourceId: 'skills-compat-claude',
        role: 'compat',
        shadowedBy: 'skills-native',
      }),
    )

    const { wrapper } = await mountSkills(scan, '/skills/deploy')

    expect(wrapper.get('[data-testid="installation-caption-shadowed"]').text()).toContain(
      'the copy at ~/.agents/skills/deploy takes precedence',
    )
  })

  it('keeps Remove on the Installation card and Install on the skill menu', async () => {
    const { wrapper } = await mountSkills(baseScan(), '/skills/deploy')

    await wrapper.get('[data-testid="skill-actions"]').trigger('click')

    const menu = wrapper.get('[data-testid="skill-menu"]')
    expect(menu.text()).toContain('Reveal in Finder')
    expect(menu.text()).toContain('Install to another agent…')
    expect(menu.find('[data-testid="installation-remove"]').exists()).toBe(false)
  })

  it('explains a Detected card by its source role', async () => {
    const { wrapper } = await mountSkills(baseScan(), '/skills/review')

    expect(wrapper.get('[data-testid="installation-caption-native"]').text()).toBe('Native installation')
  })

  it('puts the folder glyph and a title on the inline reveal, never the external-link arrow', async () => {
    const { wrapper } = await mountSkills(baseScan(), '/skills/deploy')

    const reveal = wrapper.get('[data-testid="installation-reveal-inline"]')
    expect(reveal.attributes('aria-label')).toBe('Reveal Claude Code at ~/.claude/skills/deploy in Finder')
    expect(reveal.attributes('title')).toBe('Reveal Claude Code at ~/.claude/skills/deploy in Finder')
    expect(reveal.get('svg').classes()).toContain('lucide-folder-open')
    expect(wrapper.find('svg.lucide-external-link').exists()).toBe(false)
  })

  it('names two Installations of one skill apart by their paths', async () => {
    const scan = baseScan()
    scan.resources.push(
      resource({
        sourceId: 'skills-compat',
        path: '~/.agents/skills/deploy',
        files: [{ path: '~/.agents/skills/deploy/SKILL.md', size: 320 }],
      }),
    )
    scan.installations = [
      installation({
        sourceId: 'skills-native',
        resourcePath: '~/.claude/skills/deploy',
        resolvedPath: '/fixture/.claude/skills/deploy',
      }),
      installation({
        sourceId: 'skills-compat',
        role: 'compat',
        resourcePath: '~/.agents/skills/deploy',
        resolvedPath: '/fixture/.agents/skills/deploy',
      }),
    ]

    const { wrapper } = await mountSkills(scan, '/skills/deploy')

    const reveals = wrapper.findAll('[data-testid="installation-reveal-inline"]')
    const actions = wrapper.findAll('[data-testid="installation-actions"]')
    expect(reveals.map((reveal) => reveal.attributes('aria-label'))).toEqual([
      'Reveal Claude Code at ~/.agents/skills/deploy in Finder',
      'Reveal Claude Code at ~/.claude/skills/deploy in Finder',
    ])
    expect(actions.map((action) => action.attributes('aria-label'))).toEqual([
      'Actions for Claude Code at ~/.agents/skills/deploy',
      'Actions for Claude Code at ~/.claude/skills/deploy',
    ])
  })

  it('shows a linked Installation’s path with an arrow to its target', async () => {
    const scan = baseScan()
    scan.installations = [installation({ linkTarget: '~/.agents/skills/deploy' })]

    const { wrapper } = await mountSkills(scan, '/skills/deploy')

    expect(wrapper.get('[data-testid="installation-path"]').text()).toBe(
      '~/.claude/skills/deploy → ~/.agents/skills/deploy',
    )
  })

  it('moves through the Skill actions menu with the arrow keys and returns focus to its trigger', async () => {
    const { wrapper } = await mountSkills(baseScan(), '/skills/deploy')
    const trigger = wrapper.get('[data-testid="skill-actions"]')

    await trigger.trigger('click')
    await flushPromises()

    const menu = wrapper.get('[data-testid="skill-menu"]')
    const items = menu.findAll('[role="menuitem"]')
    expect(items.length).toBeGreaterThan(1)
    expect(document.activeElement).toBe(items[0]?.element)

    keydown(menu.element, 'ArrowDown')
    expect(document.activeElement).toBe(items[1]?.element)

    keydown(menu.element, 'End')
    expect(document.activeElement).toBe(items.at(-1)?.element)

    keydown(menu.element, 'Escape')
    await flushPromises()

    expect(wrapper.find('[data-testid="skill-menu"]').exists()).toBe(false)
    expect(document.activeElement).toBe(trigger.element)
  })

  it('shows the raw SKILL.md and resets the preview tab when the skill changes', async () => {
    const { wrapper, router } = await mountSkills(baseScan(), '/skills/deploy')

    expect(wrapper.get('[data-testid="skill-preview"]').text()).toContain('# Deploy')
    expect(wrapper.get('[data-testid="skill-preview"]').text()).toContain('Ship a release.')

    await wrapper.get('[data-preview="skill-md"]').trigger('click')
    expect(wrapper.get('[data-preview="skill-md"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[data-testid="skill-preview"]').text()).toContain('name: deploy')
    expect(wrapper.get('[data-testid="skill-preview"]').text()).toContain('description: Ship a release.')

    await router.push('/skills/review')
    await flushPromises()

    expect(wrapper.get('[data-preview="overview"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[data-preview="skill-md"]').attributes('aria-pressed')).toBe('false')
    expect(wrapper.get('[data-testid="skill-preview"]').text()).toContain('# Review')
  })

  it('explains a selection the last scan no longer contains', async () => {
    const { wrapper, router } = await mountSkills(baseScan(), '/skills/ghost')

    expect(wrapper.get('[data-testid="skills-stale"]').text()).toContain('No longer in the last scan')
    expect(wrapper.get('[data-testid="skills-stale"]').text()).toContain('ghost')

    await wrapper.get('[data-testid="skills-stale-clear"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/skills')
    expect(wrapper.find('[data-testid="skills-placeholder"]').exists()).toBe(true)
  })

  it('draws every Installation uncapped', async () => {
    const scan = baseScan()
    const crowd = Array.from({ length: 120 }, (_, index) => {
      const path: HomePath = `~/.claude/skills/deploy-${index}`
      return installation({
        sourceId: `skills-native-${index}`,
        resourcePath: path,
        resolvedPath: `/fixture/.claude/skills/deploy-${index}`,
      })
    })
    scan.installations = crowd
    scan.resources = [
      resource({
        path: '~/.claude/skills/deploy-0',
        files: [{ path: '~/.claude/skills/deploy-0/SKILL.md', size: 1 }],
      }),
    ]

    const { wrapper } = await mountSkills(scan, '/skills/deploy')

    expect(wrapper.findAll('[data-testid="installation"]')).toHaveLength(120)
  })

  it('explains a Broken Installation and never renders a Markdown body', async () => {
    const { wrapper } = await mountSkills(baseScan(), '/skills/release-notes')

    expect(wrapper.get('[data-testid="skill-broken-notice"]').text()).toContain(
      'A required frontmatter field is missing.',
    )
    expect(wrapper.get('[data-testid="skill-broken-notice"]').text()).not.toContain(brokenProblem.message)
    expect(wrapper.find('[data-testid="skill-detail-description"]').exists()).toBe(false)
    const detailHtml = wrapper.get('[data-testid="skill-detail"]').html()
    expect(detailHtml).not.toContain('# release-notes')
    expect(detailHtml).not.toContain('<h1')
  })

  it('keeps a name with a slash and spaces intact in the route and the pane', async () => {
    const { wrapper, router } = await mountSkills(baseScan())

    await wrapper.get('[data-skill-key="deploy / staging"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/skills/deploy%20%2F%20staging')
    expect(router.currentRoute.value.params.name).toBe('deploy / staging')
    expect(wrapper.get('[data-testid="skill-detail-name"]').text()).toBe('deploy / staging')
  })

  it('keeps a percent sign in a name intact in the route and the pane', async () => {
    const scan = baseScan()
    scan.resources = [
      ...scan.resources,
      resource({
        name: '100% coverage',
        id: '100%-coverage',
        path: '~/.claude/skills/100-percent-coverage',
        description: 'Checks coverage.',
        files: [{ path: '~/.claude/skills/100-percent-coverage/SKILL.md', size: 1 }],
      }),
    ]
    scan.installations = [
      ...scan.installations,
      installation({
        name: '100% coverage',
        resourcePath: '~/.claude/skills/100-percent-coverage',
        resolvedPath: '/fixture/.claude/skills/100-percent-coverage',
      }),
    ]

    const { wrapper, router } = await mountSkills(scan)

    await wrapper.get('[data-skill-key="100% coverage"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/skills/100%25%20coverage')
    expect(router.currentRoute.value.params.name).toBe('100% coverage')
    expect(wrapper.get('[data-testid="skill-detail-name"]').text()).toBe('100% coverage')
  })

  it('shows the no-agents state as its own absence', async () => {
    const scan = baseScan()
    scan.agents = []
    scan.installations = []
    scan.resources = []

    const { wrapper } = await mountSkills(scan)

    expect(wrapper.get('[data-testid="skills-no-agents"]').text()).toContain('No agents are selected')
    expect(wrapper.find('[data-testid="skills-empty"]').exists()).toBe(false)
  })

  it('restores the rail from the list header beside the title', async () => {
    globalThis.localStorage.setItem(SIDEBAR_RAIL_STORAGE_KEY, 'true')

    const { wrapper } = await mountSkills(baseScan())
    const list = wrapper.get('[data-testid="skills-list"]')
    const restore = list.get('[aria-label="Show sidebar"]')

    expect(restore.attributes('title')).toBe('Show sidebar — ⌘\\')
    expect(restore.attributes('type')).toBe('button')
    expect(restore.classes()).toContain('ds-no-drag')

    await restore.trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="app-sidebar"]').classes()).toContain('w-sidebar')
    expect(list.find('[aria-label="Show sidebar"]').exists()).toBe(false)
  })

  it('keeps the restore control while a skill is selected', async () => {
    globalThis.localStorage.setItem(SIDEBAR_RAIL_STORAGE_KEY, 'true')

    const { wrapper } = await mountSkills(baseScan(), '/skills/review')

    expect(wrapper.find('[data-testid="skills-list"] [aria-label="Show sidebar"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="skill-detail-name"]').text()).toBe('Review')
  })

  it('expands the rail from the Skills screen with ⌘\\', async () => {
    globalThis.localStorage.setItem(SIDEBAR_RAIL_STORAGE_KEY, 'true')

    const { wrapper } = await mountSkills(baseScan())

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: '\\', code: 'Backslash', metaKey: true, bubbles: true, cancelable: true }),
    )
    await flushPromises()

    expect(wrapper.get('[data-testid="app-sidebar"]').classes()).toContain('w-sidebar')
    expect(wrapper.find('[aria-label="Show sidebar"]').exists()).toBe(false)
  })

  it('makes the list header the drag region and every control in it opt out', async () => {
    const { wrapper } = await mountSkills(baseScan())
    const list = wrapper.get('[data-testid="skills-list"]')

    expect(list.get(':scope > .ds-drag').classes()).toContain('ds-drag')
    expect(list.get('[aria-label="Filter by status"]').classes()).toContain('ds-no-drag')
    expect(list.get('[data-testid="skills-filter"]').classes()).toContain('ds-no-drag')
    expect(list.get('[data-testid="skills-install"]').element.closest('.ds-no-drag')).not.toBeNull()
  })
})
