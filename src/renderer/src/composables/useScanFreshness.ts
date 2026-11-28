import { computed, onMounted, onUnmounted, ref, type ComputedRef } from 'vue'

import { describeScanAge } from '../derive/scan-freshness'
import { useAppStateStore } from '../stores/app-state'

/**
 * The one sentence that says how fresh the inventory is. Both screens say it
 * once, in the toolbar, and never repeat it per pane
 * (`docs/product/skills-ux.md`). A running scan keeps the previous counts on
 * screen, so the sentence says that rather than pretending they are current.
 *
 * The clock ticks separately from state pushes: a scan finishes and then time
 * keeps passing, so "Scanned 2 minutes ago" must advance without one.
 */
export interface ScanFreshnessOptions {
  /**
   * What to say while a scan runs. The status sentence is the default because
   * the counts on screen are the last scan's; a screen that already shows the
   * scan in its own row asks for the last completed scan's age instead.
   */
  readonly whileScanning?: 'status' | 'last-scan'
}

export const useScanFreshness = (options: ScanFreshnessOptions = {}): ComputedRef<string> => {
  const store = useAppStateStore()
  const now = ref(Date.now())
  let timer: ReturnType<typeof setInterval> | undefined

  onMounted(() => {
    timer = setInterval(() => {
      now.value = Date.now()
    }, 30_000)
  })

  onUnmounted(() => {
    if (timer !== undefined) clearInterval(timer)
  })

  return computed(() => {
    if (store.isScanning) {
      if (store.state?.scan === null || store.state?.scan === undefined) return 'Scanning…'
      if (options.whileScanning === 'last-scan') {
        return `Scanned ${describeScanAge(store.state.scan.completedAt, now.value)}`
      }
      return 'Scanning… counts from the last scan stand'
    }
    if (store.state?.scan === null || store.state?.scan === undefined) return 'No scan has finished yet'
    return `Scanned ${describeScanAge(store.state.scan.completedAt, now.value)}`
  })
}
