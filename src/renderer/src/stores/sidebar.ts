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

type SidebarPhase = 'open' | 'collapsing' | 'collapsed' | 'expanding'

const SHELL_DURATION_PROPERTY = '--ds-motion-shell'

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

/**
 * The shell's travel, read from the generated stylesheet rather than restated.
 * `prefers-reduced-motion` writes it as `0ms`, which makes every staged step in
 * this store finish at once — labels never fade and parts never linger.
 */
const motionShellMs = (): number => {
  if (typeof document === 'undefined') return 0
  const value = getComputedStyle(document.documentElement).getPropertyValue(SHELL_DURATION_PROPERTY)
  return Number.parseFloat(value) || 0
}

/** ⌘\ — the macOS sidebar shortcut, matched on code so the layout cannot change it. */
export const isSidebarRailShortcut = (event: KeyboardEvent): boolean =>
  event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.code === 'Backslash'

export const useSidebarStore = defineStore('sidebar', () => {
  const collapsed = ref(readStored())
  const isCollapsed = computed(() => collapsed.value)

  /**
   * The width travels for the whole shell duration; the label fade and the
   * removal of the rail's absent parts turn over at its midpoint. `phase` is
   * the whole leg, `isContentShown` is the layout half and `isLabelPainted` is
   * the opacity target. Splitting them is what lets a mid-flight re-toggle
   * reverse from where it is instead of restarting.
   */
  const phase = ref<SidebarPhase>(collapsed.value ? 'collapsed' : 'open')
  const isContentShown = ref(!collapsed.value)
  const isMoving = computed(() => phase.value === 'collapsing' || phase.value === 'expanding')
  // Painted for the fade-out half of a collapse; from the midpoint of an expand.
  const isLabelPainted = computed(() => isContentShown.value && !(isMoving.value && collapsed.value))
  // The ellipsis is held off until the label has finished fading, so it never
  // flickers in or out mid-collapse.
  const isLabelTruncated = computed(() => phase.value === 'open')

  let midpointTimer: ReturnType<typeof setTimeout> | undefined
  let endTimer: ReturnType<typeof setTimeout> | undefined

  const clearMotionTimers = (): void => {
    if (midpointTimer !== undefined) clearTimeout(midpointTimer)
    if (endTimer !== undefined) clearTimeout(endTimer)
    midpointTimer = undefined
    endTimer = undefined
  }

  const finishMotion = (isNowCollapsed: boolean): void => {
    isContentShown.value = !isNowCollapsed
    phase.value = isNowCollapsed ? 'collapsed' : 'open'
  }

  watch(collapsed, persist)

  const toggle = (): void => {
    clearMotionTimers()

    const isNowCollapsed = !collapsed.value
    collapsed.value = isNowCollapsed
    phase.value = isNowCollapsed ? 'collapsing' : 'expanding'

    const halfMs = motionShellMs() / 2
    if (halfMs === 0) {
      finishMotion(isNowCollapsed)
      return
    }

    midpointTimer = setTimeout(() => {
      isContentShown.value = !isNowCollapsed
    }, halfMs)
    endTimer = setTimeout(() => {
      finishMotion(isNowCollapsed)
    }, halfMs * 2)
  }

  return { isCollapsed, isMoving, isContentShown, isLabelPainted, isLabelTruncated, phase, toggle }
})
