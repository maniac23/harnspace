import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

/**
 * The guide is a docs artifact, served and built on its own: its root is this
 * folder, and its components are the app's — imported through the same `@`
 * alias, so the guide shows the code that ships rather than a copy of it.
 * `dist/` is ignored, like every other build output.
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  resolve: {
    alias: { '@': fileURLToPath(new URL('../../../src/renderer/src', import.meta.url)) },
  },
  plugins: [vue(), tailwindcss()],
  build: { outDir: 'dist', emptyOutDir: true },
})
