import { computed, onUnmounted, ref } from 'vue'

/**
 * The transient note a clipboard action shows. It is a view-state timer, not a
 * result: a copy that resolves `null` succeeded, and the badge is how the
 * screen says so. `docs/product/mcp-ux.md` keeps it until the next copy, a
 * route change, or a short pause; the composable owns the timer so no
 * component does.
 *
 * One record holds both the key and the outcome, so success and failure cannot
 * be shown at once; `copied` and `failed` are the two views call sites read.
 */
const COPIED_MS = 2000

type CopyOutcome = 'copied' | 'failed'

interface CopyFeedback {
  readonly key: string
  readonly outcome: CopyOutcome
}

export const useCopyFeedback = () => {
  const feedback = ref<CopyFeedback | null>(null)

  const copied = computed(() => (feedback.value?.outcome === 'copied' ? feedback.value.key : null))
  const failed = computed(() => (feedback.value?.outcome === 'failed' ? feedback.value.key : null))

  let timer: ReturnType<typeof setTimeout> | undefined

  const schedule = (): void => {
    if (timer !== undefined) clearTimeout(timer)
    timer = setTimeout(() => {
      feedback.value = null
    }, COPIED_MS)
  }

  const show = (key: string): void => {
    feedback.value = { key, outcome: 'copied' }
    schedule()
  }

  const fail = (key: string): void => {
    feedback.value = { key, outcome: 'failed' }
    schedule()
  }

  const clear = (): void => {
    feedback.value = null
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  onUnmounted(clear)

  return { copied, failed, show, fail, clear }
}
