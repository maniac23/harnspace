import { createApp } from 'vue'

import App from './App.vue'
import { router } from './router'
import './styles/app.css'

// `data-theme` is written before the app mounts, so the first paint is already
// themed. #17 moves this to the pushed state, resolved by `nativeTheme` in main,
// which is the arrangement visual-language.md specifies.
document.documentElement.dataset.theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'

createApp(App).use(router).mount('#app')
