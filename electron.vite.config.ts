import { resolve } from 'node:path'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'

// electron-vite 6's Electron→target map stops at 44, and its fallback for an
// unknown major is the *oldest* entry. Both targets are therefore pinned to
// what Electron 45 actually ships: Chromium 156 and Node 24 (issue #10, trap 7).
const CHROME_TARGET = 'chrome156'
const NODE_TARGET = 'node24'

/**
 * electron-vite forces `base: './'` for a production renderer, which is right
 * for a `file://` document and wrong for the `app://` scheme: a deep route such
 * as `/setup/1` resolves `./assets/…` under `/setup/`, so the document loads
 * without its script or stylesheet. The scheme serves `index.html` from the
 * root for every route, so absolute asset URLs are the only correct base.
 * Enforced after electron-vite's preset, which is what the order buys.
 */
const absoluteRendererBase = {
  name: 'agent-hub:absolute-renderer-base',
  enforce: 'post' as const,
  config: () => ({ base: '/' }),
}

export default defineConfig({
  main: {
    build: { target: NODE_TARGET },
    plugins: [externalizeDepsPlugin()],
  },
  preload: {
    build: { target: NODE_TARGET },
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    base: '/',
    resolve: { alias: { '@': resolve('src/renderer/src') } },
    build: {
      target: CHROME_TARGET,
      // Vite's modulepreload polyfill is an inline script, and the policy
      // admits none. Chromium 156 supports modulepreload natively.
      modulePreload: { polyfill: false },
    },
    plugins: [vue(), tailwindcss(), absoluteRendererBase],
  },
})
