import { onUnmounted, ref } from 'vue'

/**
 * The transient "Copied" note a clipboard action shows. It is a view-state
 * timer, not a result: a copy that resolves `null` succeeded, and the badge is
 * how the screen says so. `docs/product/mcp-ux.md` keeps it until the next
 * copy, a route change, or a short pause; the composable owns the timer so no
 * component does.
 */
const COPIED_MS = 2000

export const useCopyFeedback = () => {
  const copied = ref<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  const show = (key: string): void => {
    copied.value = key
    if (timer !== undefined) clearTimeout(timer)
    timer = setTimeout(() => {
      copied.value = null
    }, COPIED_MS)
  }

  const clear = (): void => {
    copied.value = null
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  onUnmounted(clear)

  return { copied, show, clear }
}
