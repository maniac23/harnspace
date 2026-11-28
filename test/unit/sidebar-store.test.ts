// @vitest-environment happy-dom
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { isSidebarRailShortcut, SIDEBAR_RAIL_STORAGE_KEY, useSidebarStore } from '../../src/renderer/src/stores/sidebar'

/**
 * The rail's state machine is the shell's one animated layout change. These
 * tests pin the public facts a caller can observe — the width, whether content
 * is laid out, whether labels are painted, and persistence — rather than the
 * timers behind them.
 */
const shortcut = (options: KeyboardEventInit = {}): KeyboardEvent =>
  new KeyboardEvent('keydown', { key: '\\', code: 'Backslash', metaKey: true, ...options })

describe('the sidebar store', () => {
  beforeEach(() => {
    globalThis.localStorage.clear()
    document.documentElement.style.removeProperty('--ds-motion-shell')
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts from the stored rail width', () => {
    globalThis.localStorage.setItem(SIDEBAR_RAIL_STORAGE_KEY, 'true')

    const store = useSidebarStore()

    expect(store.isCollapsed).toBe(true)
    expect(store.isContentShown).toBe(false)
    expect(store.isMoving).toBe(false)
    expect(store.isLabelPainted).toBe(false)
  })

  it('collapses in two stages and persists the result', async () => {
    document.documentElement.style.setProperty('--ds-motion-shell', '280ms')
    const store = useSidebarStore()

    store.toggle()
    await nextTick()

    expect(store.isCollapsed).toBe(true)
    expect(store.isMoving).toBe(true)
    expect(store.isContentShown).toBe(true)
    expect(store.isLabelPainted).toBe(false)
    expect(globalThis.localStorage.getItem(SIDEBAR_RAIL_STORAGE_KEY)).toBe('true')

    vi.advanceTimersByTime(140)
    expect(store.isContentShown).toBe(false)
    expect(store.isMoving).toBe(true)

    vi.advanceTimersByTime(140)
    expect(store.isMoving).toBe(false)
    expect(store.isContentShown).toBe(false)
  })

  it('expands in two stages and paints labels only when it lands', () => {
    globalThis.localStorage.setItem(SIDEBAR_RAIL_STORAGE_KEY, 'true')
    document.documentElement.style.setProperty('--ds-motion-shell', '280ms')
    const store = useSidebarStore()

    store.toggle()

    expect(store.isCollapsed).toBe(false)
    expect(store.isMoving).toBe(true)
    expect(store.isContentShown).toBe(false)
    expect(store.isLabelPainted).toBe(false)

    vi.advanceTimersByTime(140)
    expect(store.isContentShown).toBe(true)
    expect(store.isLabelPainted).toBe(true)
    expect(store.isLabelTruncated).toBe(false)

    vi.advanceTimersByTime(140)
    expect(store.isMoving).toBe(false)
    expect(store.isLabelTruncated).toBe(true)
  })

  it('finishes at once when reduced motion zeroes the shell duration', () => {
    document.documentElement.style.setProperty('--ds-motion-shell', '0ms')
    const store = useSidebarStore()

    store.toggle()

    expect(store.isCollapsed).toBe(true)
    expect(store.isContentShown).toBe(false)
    expect(store.isMoving).toBe(false)
  })

  it('matches only ⌘\\ and not its modifiers or another key', () => {
    expect(isSidebarRailShortcut(shortcut())).toBe(true)
    expect(isSidebarRailShortcut(shortcut({ metaKey: false, ctrlKey: true }))).toBe(false)
    expect(isSidebarRailShortcut(shortcut({ shiftKey: true }))).toBe(false)
    expect(isSidebarRailShortcut(shortcut({ code: 'Slash', key: '/' }))).toBe(false)
  })
})
