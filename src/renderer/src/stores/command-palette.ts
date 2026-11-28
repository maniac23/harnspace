import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * Whether the app-wide palette is open. The palette owns its field, listbox and
 * install view; this store owns only the one fact the shell also needs, so the
 * sidebar's search row and the global ⌘K listener reach the same palette
 * without a second overlay or a second key listener.
 */
export const useCommandPaletteStore = defineStore('command-palette', () => {
  const isOpen = ref(false)

  const open = (): void => {
    isOpen.value = true
  }

  const close = (): void => {
    isOpen.value = false
  }

  const toggle = (): void => {
    isOpen.value = !isOpen.value
  }

  return { isOpen, open, close, toggle }
})
