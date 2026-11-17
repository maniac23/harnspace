import { createApp } from 'vue'

import App from './App.vue'
import { router } from './router'
import './styles/app.css'

// In production the scheme writes `data-theme` into the document from
// `nativeTheme` before the bytes leave main, so nothing runs here. The dev
// server serves index.html untouched, so the dev origin — and only it — falls
// back to the system preference until #17 pushes the resolved theme.
const root = document.documentElement
if (root.dataset.theme !== 'light' && root.dataset.theme !== 'dark') {
  root.dataset.theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

// The policy is observed rather than reported: an offline app has nowhere to
// send a report. #18 routes this to the log sink; until then it is an error in
// the console, which is where a violation would be looked for.
document.addEventListener('securitypolicyviolation', (event) => {
  console.error(`content security policy violation: ${event.violatedDirective} ${event.blockedURI}`)
})

createApp(App).use(router).mount('#app')
