import { onUnmounted, ref } from 'vue'

/**
 * The one-time emphasis an attention link gives the thing it named. Both the
 * skill detail and the plugin inventory mark a row or a group this way, so the
 * timer and its cleanup live here rather than in two components
 * (`rules/vue.md`: shared logic goes in a composable).
 *
 * The window matches the visual language's longest transition: long enough to
 * find the row the link pointed at, short enough not to become a selection.
 */
const EMPHASIS_MS = 1600

export const useHighlight = () => {
  const highlighted = ref<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  const highlight = (key: string, element: HTMLElement | null): void => {
    highlighted.value = key
    if (element !== null && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ block: 'nearest' })
    }

    if (timer !== undefined) clearTimeout(timer)
    timer = setTimeout(() => {
      highlighted.value = null
    }, EMPHASIS_MS)
  }

  onUnmounted(() => {
    if (timer !== undefined) clearTimeout(timer)
  })

  return { highlighted, highlight }
}
