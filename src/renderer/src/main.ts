import { createPinia } from 'pinia'
import { createApp, watch } from 'vue'
import { createWebHistory } from 'vue-router'

import type { Theme } from '../../shared/ipc/state'
import App from './App.vue'
import { createAppRouter } from './router'
import { useAppStateStore } from './stores/app-state'
import './styles/app.css'

/**
 * In production the scheme writes `data-theme` from `nativeTheme` before the
 * bytes leave main, so the first frame is already correct. A pushed state is
 * what turns the lights down afterwards: the store never writes the DOM itself.
 */
const applyTheme = (theme: Theme): void => {
  const isSystemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const isDark = theme === 'dark' || (theme === 'system' && isSystemDark)
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light'
}

// The policy is observed rather than reported: an offline app has nowhere to
// send a report. #45 routes this to the log sink; until then it is an error in
// the console, which is where a violation would be looked for.
document.addEventListener('securitypolicyviolation', (event) => {
  console.error(`content security policy violation: ${event.violatedDirective} ${event.blockedURI}`)
})

const app = createApp(App).use(createPinia()).use(createAppRouter(createWebHistory()))

/**
 * State is read once, before the first paint, and every later state arrives on
 * a push. Mounting after the read is what makes the first paint carry counts.
 */
const bootstrap = async (): Promise<void> => {
  const store = useAppStateStore()
  watch(() => store.theme, applyTheme, { immediate: true })

  await store.start()
  app.mount('#app')
}

void bootstrap()
