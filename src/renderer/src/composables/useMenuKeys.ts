const menuItems = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((item) => !item.hasAttribute('disabled'))

/** The first item a caller focuses when its menu opens; false when there is none. */
export const focusFirstMenuItem = (root: HTMLElement | null): boolean => {
  if (root === null) return false
  const first = menuItems(root)[0]
  first?.focus()
  return first !== undefined
}

/**
 * The keys a `role="menu"` owns: the arrow keys move between its items with
 * wrap-around and Home and End go to the edges. Tab is left to the browser,
 * so it walks the menu's items in DOM order; the caller keeps the trigger and
 * returns focus to it when the menu closes (`docs/design/components.md`).
 */
export const handleMenuKey = (event: KeyboardEvent): void => {
  if (!(event.currentTarget instanceof HTMLElement)) return
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return

  const items = menuItems(event.currentTarget)
  if (items.length === 0) return

  const current = items.indexOf(document.activeElement as HTMLElement)
  const next =
    current === -1
      ? event.key === 'End' || event.key === 'ArrowUp'
        ? items.length - 1
        : 0
      : event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : event.key === 'ArrowDown'
            ? (current + 1) % items.length
            : (current - 1 + items.length) % items.length

  event.preventDefault()
  items[next]?.focus()
}
