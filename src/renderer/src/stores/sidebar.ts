import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

/**
 * The rail's one source of truth. `Sidebar`, its rows and the page header's
 * restore control all read this store, so collapsing from the keyboard and
 * from either toggle cannot leave two answers behind.
 *
 * Persistence is local to the renderer: the rail changes no fact on disk and
 * belongs to this window, so it is not app state and not an IPC setting.
 */
export const SIDEBAR_RAIL_STORAGE_KEY = 'agent-hub.sidebar-collapsed'

const readStored = (): boolean => {
  try {
    return globalThis.localStorage?.getItem(SIDEBAR_RAIL_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

const persist = (isCollapsedValue: boolean): void => {
  try {
    globalThis.localStorage?.setItem(SIDEBAR_RAIL_STORAGE_KEY, String(isCollapsedValue))
  } catch {
    // Storage may be unavailable; the rail still works for this session.
  }
}

/** ⌘\ — the macOS sidebar shortcut, matched on code so the layout cannot change it. */
export const isSidebarRailShortcut = (event: KeyboardEvent): boolean =>
  event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.code === 'Backslash'

export const useSidebarStore = defineStore('sidebar', () => {
  const collapsed = ref(readStored())
  const isCollapsed = computed(() => collapsed.value)

  watch(collapsed, persist)

  const toggle = (): void => {
    collapsed.value = !collapsed.value
  }

  return { isCollapsed, toggle }
})
