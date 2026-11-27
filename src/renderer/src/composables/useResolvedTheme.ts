import { readonly, ref } from 'vue'

/**
 * The resolved light/dark scheme the page is painted in. Main writes
 * `data-theme` on the document before the first paint, so the attribute — not
 * the preference — is the truth here. One observer and one ref serve every
 * mark, rather than each component watching the DOM of its own.
 */
type ResolvedTheme = 'light' | 'dark'

const resolve = (): ResolvedTheme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

const theme = ref<ResolvedTheme>(resolve())
let observer: MutationObserver | undefined

const observe = (): void => {
  if (observer !== undefined) return
  observer = new MutationObserver(() => {
    theme.value = resolve()
  })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
}

export const useResolvedTheme = () => {
  observe()
  return readonly(theme)
}
