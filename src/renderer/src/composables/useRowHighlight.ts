import { onMounted, onUnmounted, ref, type Ref } from 'vue'

/**
 * One shared hover surface for a container of rows. Rows do not paint their
 * own hover background; the surface glides to the row under the pointer.
 *
 * The surface is transform-only: every row is the same width, so a move is a
 * `translateY`. A row's position and height are read once when the pointer
 * enters it, never inside the animation frame. The 500/40 spring is in-house
 * (an estimate no library is adopted for), and reduced motion jumps it.
 *
 * The handler lives on the container rather than on every row: one delegated
 * `pointermove` knows when the pointer is over a disabled row, a label, or
 * another element that is not a row, where the surface should fade rather than
 * linger. A gutter between two rows still belongs to the list, so the surface
 * keeps gliding across it. A scroll under a still
 * pointer clears it too, so the surface never stays on a row that moved.
 */
const SPRING = { stiffness: 500, damping: 40 } as const
const SETTLE_PX = 0.5
const SETTLE_VELOCITY = 0.5
const MAX_FRAME_SECONDS = 0.064
const ROW_SELECTOR = '[data-highlight-row]'
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const DISABLED_ROW_SELECTOR = '[disabled], [aria-disabled="true"], [data-disabled="true"]'

export interface RowHighlight {
  isLit: Ref<boolean>
  surface: Ref<HTMLElement | null>
  handlePointerMove: (event: PointerEvent) => void
  clear: () => void
}

const isReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(REDUCED_MOTION_QUERY).matches

/** A disabled row is not a target: it has nothing to hover. */
const isDisabledRow = (row: HTMLElement): boolean => row.matches(DISABLED_ROW_SELECTOR)

export const useRowHighlight = (): RowHighlight => {
  const surface = ref<HTMLElement | null>(null)
  const isLit = ref(false)

  let position = 0
  let velocity = 0
  let target = 0
  let frame: number | undefined
  let lastRow: HTMLElement | null = null

  const apply = (): void => {
    if (surface.value !== null) surface.value.style.transform = `translateY(${position}px)`
  }

  const stopFrame = (): void => {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
  }

  const animate = (): void => {
    stopFrame()
    let previous = performance.now()

    const tick = (now: number): void => {
      const seconds = Math.min((now - previous) / 1000, MAX_FRAME_SECONDS)
      previous = now

      const acceleration = -SPRING.stiffness * (position - target) - SPRING.damping * velocity
      velocity += acceleration * seconds
      position += velocity * seconds

      if (Math.abs(target - position) < SETTLE_PX && Math.abs(velocity) < SETTLE_VELOCITY) {
        position = target
        velocity = 0
        apply()
        frame = undefined
        return
      }

      apply()
      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
  }

  const snapTo = (top: number): void => {
    stopFrame()
    position = top
    velocity = 0
    apply()
  }

  const lightRow = (row: HTMLElement | null): void => {
    if (row === null || isDisabledRow(row)) {
      isLit.value = false
      stopFrame()
      return
    }

    const { offsetTop, offsetHeight } = row
    target = offsetTop

    if (surface.value !== null) surface.value.style.height = `${offsetHeight}px`

    // There was no surface to glide from: put it on the row and fade it in.
    if (!isLit.value) {
      snapTo(target)
      isLit.value = true
      return
    }

    if (isReducedMotion()) {
      snapTo(target)
      return
    }

    animate()
  }

  const handlePointerMove = (event: PointerEvent): void => {
    const target = event.target instanceof Element ? event.target : null
    const row = target?.closest<HTMLElement>(ROW_SELECTOR) ?? null

    // A pointer crossing the gutter between two rows is still inside the list:
    // keep the surface moving instead of stopping it on a 2px gap. The gutter's
    // element contains rows; a group label or another element does not, so it
    // still clears.
    if (row === null && target !== null && target.querySelector(ROW_SELECTOR) !== null) return

    if (row === lastRow) return
    lastRow = row
    lightRow(row)
  }

  const clear = (): void => {
    lastRow = null
    isLit.value = false
    stopFrame()
  }

  const clearOnScroll = (): void => {
    if (isLit.value) clear()
  }

  onMounted(() => window.addEventListener('scroll', clearOnScroll, true))
  onUnmounted(() => window.removeEventListener('scroll', clearOnScroll, true))
  onUnmounted(stopFrame)

  return { isLit, surface, handlePointerMove, clear }
}
