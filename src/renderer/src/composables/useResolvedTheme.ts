import { readonly, ref } from 'vue'

/**
 * The resolved light/dark scheme the page is painted in. Main writes
 * `data-theme` on the document before the first paint, so the attribute — not
 * the preference — is the truth here. One observer and one ref serve every
 * mark, rather than each component watching the DOM of its own. The value read
 * at import is only a guess: in development the attribute lands after this
 * module imported, so the first call resyncs once the observer is attached.
 */
type ResolvedTheme = 'light' | 'dark'

const resolve = (): ResolvedTheme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

const theme = ref<ResolvedTheme>(resolve())
let observer: MutationObserver | undefined

const sync = (): void => {
  theme.value = resolve()
}

const observe = (): void => {
  if (observer !== undefined) return
  observer = new MutationObserver(sync)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  sync()
}

export const useResolvedTheme = () => {
  observe()
  return readonly(theme)
}
