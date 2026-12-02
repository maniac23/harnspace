import type { MenuItemConstructorOptions } from 'electron'
import { describe, expect, it, vi } from 'vitest'

import { buildMenuTemplate } from '../../src/main/menu'

/**
 * The application menu replaces Electron's default one, so the absence of a
 * View menu is the feature: no Reload, no Force Reload, no Toggle Developer
 * Tools. The builder is pure — the About panel and the browser handoff arrive
 * as handlers — so all of that is observable without Electron.
 */
const menuWithHandlers = () => {
  const showAboutPanel = vi.fn()
  const openExternal = vi.fn()
  return { showAboutPanel, openExternal, menu: buildMenuTemplate({ showAboutPanel, openExternal }) }
}

const flatten = (menu: readonly MenuItemConstructorOptions[]): MenuItemConstructorOptions[] =>
  menu.flatMap((item) => [item, ...(Array.isArray(item.submenu) ? flatten(item.submenu) : [])])

const rolesOf = (menu: readonly MenuItemConstructorOptions[]): string[] =>
  flatten(menu).flatMap((item) => (item.role === undefined ? [] : [item.role]))

const submenuNamed = (menu: readonly MenuItemConstructorOptions[], label: string): MenuItemConstructorOptions[] => {
  const top = menu.find((item) => item.label === label)
  if (top === undefined || !Array.isArray(top.submenu)) throw new Error(`no ${label} submenu`)
  return top.submenu
}

const itemLabelled = (menu: readonly MenuItemConstructorOptions[], label: string): MenuItemConstructorOptions => {
  const item = flatten(menu).find((candidate) => candidate.label === label)
  if (item === undefined) throw new Error(`no ${label} item`)
  return item
}

/** Electron passes `(menuItem, window, event)`; these handlers ignore all three. */
const choose = (item: MenuItemConstructorOptions): void => {
  if (item.click === undefined) throw new Error('item has no click handler')
  const click = item.click as unknown as () => void
  click()
}

describe('the application menu', () => {
  it('is App, Edit and Window only, so no View menu can ship reload or developer tools', () => {
    const { menu } = menuWithHandlers()

    expect(menu.map((item) => item.label)).toEqual(['Harnspace', 'Edit', 'Window'])
    expect(rolesOf(menu)).not.toContain('reload')
    expect(rolesOf(menu)).not.toContain('forceReload')
    expect(rolesOf(menu)).not.toContain('toggleDevTools')
  })

  it('keeps the standard editing roles, so the system shortcuts keep working', () => {
    const { menu } = menuWithHandlers()

    expect(rolesOf(submenuNamed(menu, 'Edit'))).toEqual([
      'undo',
      'redo',
      'cut',
      'copy',
      'paste',
      'pasteAndMatchStyle',
      'delete',
      'selectAll',
    ])
  })

  it('wires About to the injected panel and Check for Updates to the releases URL', () => {
    const { showAboutPanel, openExternal, menu } = menuWithHandlers()

    choose(itemLabelled(menu, 'About Harnspace'))
    expect(showAboutPanel).toHaveBeenCalledOnce()

    choose(itemLabelled(menu, 'Check for Updates…'))
    expect(openExternal).toHaveBeenCalledExactlyOnceWith('https://github.com/maniac23/harnspace/releases/latest')
  })

  it('takes the app name from its caller so labels and roles cannot disagree', () => {
    const menu = buildMenuTemplate({ showAboutPanel: vi.fn(), openExternal: vi.fn() }, 'Example')

    expect(menu[0]?.label).toBe('Example')
    expect(itemLabelled(menu, 'About Example')).toBeDefined()
  })

  it('gives Window minimize, zoom and bring-all-to-front', () => {
    const { menu } = menuWithHandlers()

    expect(rolesOf(submenuNamed(menu, 'Window'))).toEqual(['minimize', 'zoom', 'front'])
  })
})
