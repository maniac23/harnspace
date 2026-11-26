import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

/**
 * The section prototypes are docs artifacts, served and built on their own, the
 * same arrangement as the design guide: one HTML page per screen, and every
 * component imported through the app's `@` alias, so a prototype shows the code
 * that ships rather than a copy of it.
 *
 * Values come from `src/tokens/tokens.json` through the app's own stylesheet;
 * `pnpm prototypes` regenerates them first. No page restates one.
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  resolve: {
    alias: { '@': fileURLToPath(new URL('../../../src/renderer/src', import.meta.url)) },
  },
  plugins: [vue(), tailwindcss()],
  // A port of its own, clear of the app on 5173 and of the guide. Override with
  // PROTOTYPES_PORT when even this one is busy; Vite shifts to the next free
  // port only when the chosen one is taken and the override is not set.
  server: { port: Number(process.env.PROTOTYPES_PORT ?? 5387) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      // One entry per screen; the next section prototype adds its own.
      input: {
        dashboard: fileURLToPath(new URL('dashboard/index.html', import.meta.url)),
        skills: fileURLToPath(new URL('skills/index.html', import.meta.url)),
        plugins: fileURLToPath(new URL('plugins/index.html', import.meta.url)),
        mcp: fileURLToPath(new URL('mcp/index.html', import.meta.url)),
        agents: fileURLToPath(new URL('agents/index.html', import.meta.url)),
        settings: fileURLToPath(new URL('settings/index.html', import.meta.url)),
        setup: fileURLToPath(new URL('setup/index.html', import.meta.url)),
      },
    },
  },
})
