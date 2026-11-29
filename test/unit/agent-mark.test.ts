// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Component } from 'vue'

import type { AgentId } from '../../src/shared/agents'
import claudeCode from '../../src/renderer/src/assets/agents/claude-code.svg'
import codexDark from '../../src/renderer/src/assets/agents/codex-on-dark.svg'
import codexLight from '../../src/renderer/src/assets/agents/codex-on-light.svg'
import copilotDark from '../../src/renderer/src/assets/agents/copilot-on-dark.svg'
import copilotLight from '../../src/renderer/src/assets/agents/copilot-on-light.svg'
import cursorDark from '../../src/renderer/src/assets/agents/cursor-on-dark.svg'
import cursorLight from '../../src/renderer/src/assets/agents/cursor-on-light.svg'
import opencode from '../../src/renderer/src/assets/agents/opencode.svg'

/**
 * The mark's public contract is the file it paints, so the tests read `src`
 * from the rendered image (`docs/design/icons.md`, "Agent marks"). Three
 * agents ship a light and a dark upstream file; Claude Code and OpenCode ship
 * one. Each test re-imports the module graph because the theme reader holds its
 * ref and observer at module scope.
 */

const AGENTS: readonly AgentId[] = ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode']

const LIGHT: Readonly<Record<AgentId, string>> = {
  'claude-code': claudeCode,
  codex: codexLight,
  opencode,
  cursor: cursorLight,
  'copilot-vscode': copilotLight,
}

const DARK: Readonly<Record<AgentId, string>> = {
  ...LIGHT,
  codex: codexDark,
  cursor: cursorDark,
  'copilot-vscode': copilotDark,
}

type Marks = ReadonlyMap<AgentId, VueWrapper>

const mounted: VueWrapper[] = []

beforeEach(() => {
  vi.resetModules()
  document.documentElement.dataset.theme = 'light'
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  document.documentElement.removeAttribute('data-theme')
})

const mountMarks = (component: Component): Marks => {
  const marks = AGENTS.map((agent): [AgentId, VueWrapper] => {
    const wrapper = mount(component, { props: { agent } })
    mounted.push(wrapper)
    return [agent, wrapper]
  })
  return new Map(marks)
}

const sources = (marks: Marks): Partial<Record<AgentId, string>> => {
  const result: Partial<Record<AgentId, string>> = {}
  for (const [agent, wrapper] of marks) result[agent] = wrapper.get('img').attributes('src')
  return result
}

describe('AgentMark', () => {
  it('paints the files for a theme written after import but before the first mount', async () => {
    document.documentElement.removeAttribute('data-theme')
    const { default: AgentMark } = await import('../../src/renderer/src/components/AgentMark/AgentMark.vue')
    document.documentElement.dataset.theme = 'dark'

    expect(sources(mountMarks(AgentMark))).toEqual(DARK)
  })

  it('swaps the dual-file marks when the theme changes, and only those', async () => {
    const { default: AgentMark } = await import('../../src/renderer/src/components/AgentMark/AgentMark.vue')
    const marks = mountMarks(AgentMark)
    expect(sources(marks)).toEqual(LIGHT)

    document.documentElement.dataset.theme = 'dark'
    await flushPromises()
    expect(sources(marks)).toEqual(DARK)

    document.documentElement.dataset.theme = 'light'
    await flushPromises()
    expect(sources(marks)).toEqual(LIGHT)
  })
})
