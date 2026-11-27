import { onMounted, onUnmounted } from 'vue'

/**
 * The two keys every browse list owns: ⌘F focuses and selects the search
 * field, and Esc clears the search first, then the selection. A section adds
 * its own arrow-key or popover handling around this (`skills-ux.md`,
 * `plugins-ux.md`).
 */
export interface ListKeyActions {
  searchInput: () => HTMLInputElement | null
  clearFilters: () => void
  /** True while a query or a chip is narrowing the list; Esc clears that first. */
  hasFilters?: () => boolean
  clearSelection?: () => void
}

export const handleListKey = (event: KeyboardEvent, actions: ListKeyActions): boolean => {
  if (event.metaKey && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    actions.searchInput()?.focus()
    actions.searchInput()?.select()
    return true
  }

  if (event.key !== 'Escape') return false

  if (event.target instanceof HTMLElement && event.target === actions.searchInput()) {
    event.preventDefault()
    actions.clearFilters()
    return true
  }

  if (actions.hasFilters?.() === true) {
    event.preventDefault()
    actions.clearFilters()
    return true
  }

  if (actions.clearSelection !== undefined) {
    event.preventDefault()
    actions.clearSelection()
    return true
  }
  return false
}

export const useListKeys = (actions: ListKeyActions): void => {
  const onKeydown = (event: KeyboardEvent): void => {
    handleListKey(event, actions)
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onUnmounted(() => window.removeEventListener('keydown', onKeydown))
}
