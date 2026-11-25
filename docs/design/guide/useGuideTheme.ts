import { defineStore } from 'pinia'
import { ref } from 'vue'

export type Theme = 'light' | 'dark'

/**
 * The guide's theme, in a store because the toggle, the swatches and the audit
 * all read it. The guide is not the app: there, main resolves the theme from
 * `nativeTheme` and writes it before first paint. Here the document starts
 * light and the toggle rewrites `data-theme` on the root — the same attribute,
 * one writer.
 */
export const useGuideThemeStore = defineStore('guide-theme', () => {
  const theme = ref<Theme>('light')

  const setTheme = (next: Theme): void => {
    const root = document.documentElement
    // Open the measurement window before the colours change: a transition that
    // has already started is not cancelled by disabling transitions, so the
    // class has to be in place first. `ContrastTable` removes it after its audit.
    root.classList.add('guide-measuring')
    theme.value = next
    root.dataset.theme = next
  }

  const toggle = (): void => {
    setTheme(theme.value === 'light' ? 'dark' : 'light')
  }

  return { theme, setTheme, toggle }
})
