// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { createMemoryHistory, createRouter, RouterLink, type Router } from 'vue-router'

import AppLogo from '../../src/renderer/src/components/AppLogo/AppLogo.vue'
import ScanFailureBanner from '../../src/renderer/src/components/ScanFailureBanner/ScanFailureBanner.vue'
import SkillStatus from '../../src/renderer/src/components/SkillStatus/SkillStatus.vue'
import Button from '../../src/renderer/src/components/ui/Button/Button.vue'
import Card from '../../src/renderer/src/components/ui/Card/Card.vue'
import CountCard from '../../src/renderer/src/components/ui/CountCard/CountCard.vue'
import Dialog from '../../src/renderer/src/components/ui/Dialog/Dialog.vue'
import EmptyState from '../../src/renderer/src/components/ui/EmptyState/EmptyState.vue'
import FormRow from '../../src/renderer/src/components/ui/FormRow/FormRow.vue'
import IconTile from '../../src/renderer/src/components/ui/IconTile/IconTile.vue'
import Input from '../../src/renderer/src/components/ui/Input/Input.vue'
import ListRow from '../../src/renderer/src/components/ui/ListRow/ListRow.vue'
import Menu from '../../src/renderer/src/components/ui/Menu/Menu.vue'
import MenuItem from '../../src/renderer/src/components/ui/MenuItem/MenuItem.vue'
import Notice from '../../src/renderer/src/components/ui/Notice/Notice.vue'
import PageHeader from '../../src/renderer/src/components/ui/PageHeader/PageHeader.vue'
import Pill from '../../src/renderer/src/components/ui/Pill/Pill.vue'
import ProgressBar from '../../src/renderer/src/components/ui/ProgressBar/ProgressBar.vue'
import SearchField from '../../src/renderer/src/components/ui/SearchField/SearchField.vue'
import Select from '../../src/renderer/src/components/ui/Select/Select.vue'
import Sidebar from '../../src/renderer/src/components/ui/Sidebar/Sidebar.vue'
import SidebarBrand from '../../src/renderer/src/components/ui/SidebarBrand/SidebarBrand.vue'
import SidebarFooter from '../../src/renderer/src/components/ui/SidebarFooter/SidebarFooter.vue'
import SidebarGroup from '../../src/renderer/src/components/ui/SidebarGroup/SidebarGroup.vue'
import SidebarItem from '../../src/renderer/src/components/ui/SidebarItem/SidebarItem.vue'
import SidebarRestore from '../../src/renderer/src/components/ui/SidebarRestore/SidebarRestore.vue'
import StatusLabel from '../../src/renderer/src/components/ui/StatusLabel/StatusLabel.vue'
import { SIDEBAR_RAIL_STORAGE_KEY, useSidebarStore } from '../../src/renderer/src/stores/sidebar'

/**
 * The ported components' public contracts, not their internals: a field is
 * `v-model`-able, a control never submits by accident, a row with a `to` is a
 * real link, and the rail is one persisted boolean shared by its rows and the
 * keyboard shortcut.
 */

const Stub = { template: '<div />' }

const routerAt = async (path: string): Promise<Router> => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/dashboard', component: Stub },
      { path: '/skills', component: Stub },
      { path: '/skills/:name', component: Stub },
    ],
  })
  await router.push(path)
  await router.isReady()
  return router
}

const mounted: VueWrapper[] = []

beforeEach(() => {
  setActivePinia(createPinia())
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  document.documentElement.removeAttribute('data-theme')
})

const mountWith = (component: Parameters<typeof mount>[0], options: Record<string, unknown> = {}) => {
  const wrapper = mount(component, options)
  mounted.push(wrapper)
  return wrapper
}

describe('Button', () => {
  it('is a non-submitting button by default and carries its styling hooks', () => {
    const wrapper = mountWith(Button, { slots: { default: 'Install' } })
    const button = wrapper.get('button')

    expect(button.attributes('type')).toBe('button')
    expect(button.attributes('data-variant')).toBe('default')
    expect(button.attributes('data-size')).toBe('md')
    expect(button.classes()).toContain('rounded-pill')
  })

  it('passes data-testid through and keeps the destructive variant outlined', () => {
    const wrapper = mountWith(Button, {
      props: { variant: 'destructive', size: 'sm' },
      attrs: { 'data-testid': 'remove-confirm' },
      slots: { default: 'Remove' },
    })
    const button = wrapper.get('[data-testid="remove-confirm"]')

    expect(button.attributes('data-variant')).toBe('destructive')
    expect(button.classes()).toContain('text-status-broken')
    expect(button.classes()).toContain('border')
  })

  it('renders its child through as-child without giving a link a type', async () => {
    const router = await routerAt('/dashboard')
    const wrapper = mountWith(Button, {
      props: { asChild: true },
      global: { plugins: [router] },
      slots: { default: { components: { RouterLink }, template: '<RouterLink to="/skills">Skills</RouterLink>' } },
    })
    const link = wrapper.get('a')

    expect(link.attributes('href')).toBe('/skills')
    expect(link.attributes('type')).toBeUndefined()
    expect(link.classes()).toContain('rounded-pill')
  })
})

describe('fields', () => {
  it('Input is v-model-able and forwards data-testid and aria-invalid', async () => {
    const wrapper = mountWith(Input, {
      props: { modelValue: '' },
      attrs: { 'data-testid': 'skill-name', 'aria-invalid': 'true' },
    })
    const input = wrapper.get('input')

    expect(input.attributes('data-testid')).toBe('skill-name')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(input.classes()).toContain('aria-invalid:border-status-broken')

    await input.setValue('deploy')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['deploy'])
  })

  it('Select is v-model-able', async () => {
    const wrapper = mountWith(Select, {
      props: { modelValue: 'a' },
      slots: { default: '<option value="a">A</option><option value="b">B</option>' },
    })
    const select = wrapper.get('select')

    await select.setValue('b')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['b'])
  })

  it('FormRow lets a caller split the label without losing its typography', () => {
    const wrapper = mountWith(FormRow, {
      slots: {
        label: '<span data-testid="operation">Remove</span><span data-testid="resource">deploy</span>',
        default: '<span />',
      },
    })

    const label = wrapper.get('p')
    expect(label.classes()).toContain('text-base')
    expect(label.get('[data-testid="operation"]').text()).toBe('Remove')
    expect(label.get('[data-testid="resource"]').text()).toBe('deploy')
  })

  it('FormRow puts an optional leading slot before the label and hint', () => {
    const wrapper = mountWith(FormRow, {
      props: { label: 'Claude Code', hint: 'Available' },
      slots: { leading: '<img data-testid="leading" alt="" />', default: '<span />' },
    })

    const column = wrapper.get('.grid > div')
    const children = [...column.element.children]

    expect(children[0]?.getAttribute('data-testid')).toBe('leading')
    expect(column.get('p').text()).toBe('Claude Code')
    expect(column.text()).toContain('Available')
  })

  it('FormRow renders the label block full width when no leading slot is given', () => {
    const wrapper = mountWith(FormRow, {
      props: { label: 'Theme', hint: 'Light, dark or system.' },
      slots: { default: '<span />' },
    })

    const column = wrapper.get('.grid > div')
    expect(column.element.children[0]?.getAttribute('class')).toContain('min-w-0')
    expect(column.element.children[0]?.getAttribute('class')).toContain('flex-1')
  })

  it.each([
    { name: 'untitled padded', isTitled: false, body: 'padded', expectedClasses: ['p-5'] },
    { name: 'titled padded', isTitled: true, body: 'padded', expectedClasses: ['px-5', 'pb-5'] },
    { name: 'untitled flush', isTitled: false, body: 'flush', expectedClasses: [] },
    { name: 'titled flush', isTitled: true, body: 'flush', expectedClasses: [] },
  ])('Card computes $name body padding in one place', ({ isTitled, body, expectedClasses }) => {
    const wrapper = mountWith(Card, {
      props: { title: isTitled ? 'Title' : undefined, body },
      slots: { default: 'Body' },
    })

    expect(wrapper.get('section > div').classes()).toEqual(expectedClasses)
  })

  it.each([
    { name: 'untitled', isTitled: false },
    { name: 'titled', isTitled: true },
  ])('Card supports a $name padded divided-list body without restating side padding', ({ isTitled }) => {
    const wrapper = mountWith(Card, {
      props: { title: isTitled ? 'Title' : undefined, body: 'list' },
      slots: { default: '<div class="divide-y divide-border"><div>Row</div></div>' },
    })

    expect(wrapper.get('section > div').classes()).toEqual(['px-5'])
    expect(wrapper.get('section > div > div').classes()).not.toContain('px-5')
  })

  it('SearchField is v-model-able and shows its shortcut', async () => {
    const wrapper = mountWith(SearchField, {
      props: { modelValue: '', placeholder: 'Search skills', shortcut: '⌘K' },
    })

    await wrapper.get('input').setValue('deploy')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['deploy'])
    expect(wrapper.get('kbd').text()).toBe('⌘K')
  })

  it('SearchField lets the caller override the input accessible name', () => {
    const wrapper = mountWith(SearchField, {
      props: { placeholder: 'Type a command' },
      attrs: { 'aria-label': 'Commands' },
    })

    expect(wrapper.get('input').attributes('aria-label')).toBe('Commands')
  })

  it('SearchField exposes focus without the caller reaching into its DOM', () => {
    const wrapper = mountWith(SearchField, {
      props: { placeholder: 'Search skills' },
      attachTo: document.body,
    })

    ;(wrapper.vm as unknown as { focus: () => void }).focus()

    expect(document.activeElement).toBe(wrapper.get('input').element)
  })
})

describe('rows and controls', () => {
  it('MenuItem never submits a form', () => {
    const wrapper = mountWith(MenuItem, { slots: { default: 'Reveal' } })

    expect(wrapper.get('button').attributes('type')).toBe('button')
    expect(wrapper.get('button').attributes('role')).toBe('menuitem')
  })

  it('moves focus through a menu with the arrow keys, Home and End, skipping disabled items', async () => {
    const wrapper = mountWith(Menu, {
      attachTo: document.body,
      slots: {
        default: {
          components: { MenuItem },
          template: '<MenuItem>Reveal</MenuItem><MenuItem disabled>Remove</MenuItem><MenuItem>Install</MenuItem>',
        },
      },
    })
    const menu = wrapper.get('[role="menu"]')
    const items = wrapper.findAll('[role="menuitem"]')
    const first = items[0]
    const last = items[2]
    if (first === undefined || last === undefined) throw new Error('the menu lost an item')

    // The menu can open before any item holds focus; the edge depends on direction.
    await menu.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(last.element)
    ;(document.activeElement as HTMLElement | null)?.blur()
    await menu.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(first.element)

    const firstElement = first.element as HTMLElement
    firstElement.focus()
    await menu.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(last.element)

    await menu.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(first.element)

    await menu.trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(last.element)

    await menu.trigger('keydown', { key: 'Home' })
    expect(document.activeElement).toBe(first.element)

    await menu.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(last.element)
  })

  it('ListRow is a plain box until it has a destination, then a RouterLink', async () => {
    const plain = mountWith(ListRow)
    expect(plain.element.tagName).toBe('DIV')

    const router = await routerAt('/skills')
    const link = mountWith(ListRow, {
      props: { to: '/skills' },
      global: { plugins: [router] },
    })

    expect(link.element.tagName).toBe('A')
    expect(link.attributes('href')).toBe('/skills')
    expect(link.attributes('aria-current')).toBe('page')
  })

  it('ListRow can join a shared highlight without being a link', () => {
    const row = mountWith(ListRow, { props: { isHighlightable: true } })

    expect(row.attributes('data-highlight-row')).toBe('true')
    expect(row.element.tagName).toBe('DIV')
  })

  it('StatusLabel carries the tone and the shape, never colour alone', () => {
    const wrapper = mountWith(StatusLabel, {
      props: { tone: 'drifted', icon: 'warning' },
      attrs: { 'data-testid': 'status' },
      slots: { default: 'Drifted' },
    })

    expect(wrapper.get('[data-testid="status"]').classes()).toContain('text-status-drifted')
    expect(wrapper.find('svg').exists()).toBe(true)
    expect(wrapper.text()).toBe('Drifted')
  })

  it('SkillStatus is the tinted chip, not a StatusLabel', () => {
    const wrapper = mountWith(SkillStatus, { props: { status: 'broken' } })
    const chip = wrapper.get('[data-testid="skill-status"]')

    expect(chip.attributes('data-status')).toBe('broken')
    expect(chip.classes()).toContain('bg-status-broken-tint')
    expect(chip.classes()).toContain('text-status-broken')
    expect(chip.classes()).toContain('rounded-pill')
    expect(chip.find('svg').exists()).toBe(true)
    expect(chip.text()).toBe('Broken')
  })

  it('SkillStatus shows the detail header’s Healthy summary on the ok tint', () => {
    const wrapper = mountWith(SkillStatus, { props: { status: 'healthy' } })
    const chip = wrapper.get('[data-testid="skill-status"]')

    expect(chip.classes()).toContain('bg-status-ok-tint')
    expect(chip.text()).toBe('Healthy')
    expect(chip.find('svg').exists()).toBe(false)
  })
})

describe('state surfaces', () => {
  it('Notice’s broken tone is an alert, tinted and shaped, not just red', () => {
    const wrapper = mountWith(Notice, {
      props: { tone: 'broken' },
      slots: { default: 'The restore did not finish.' },
    })

    expect(wrapper.attributes('role')).toBe('alert')
    expect(wrapper.classes()).toContain('bg-status-broken-tint')
    expect(wrapper.get('svg').classes()).toContain('text-status-broken')
  })

  it('keeps Notice’s warning tone a status with the attention glyph', () => {
    const wrapper = mountWith(Notice, {
      props: { tone: 'warning' },
      slots: { default: 'An agent has drifted.' },
    })

    expect(wrapper.attributes('role')).toBe('status')
    expect(wrapper.get('svg').classes()).toContain('text-status-drifted')
  })

  it('gives a dismissible Notice a named control and emits dismiss', async () => {
    const plain = mountWith(Notice, { slots: { default: 'Nothing to dismiss.' } })
    expect(plain.find('[data-testid="notice-dismiss"]').exists()).toBe(false)

    const wrapper = mountWith(Notice, {
      props: { tone: 'neutral', isDismissible: true },
      slots: { default: 'An interrupted write was found.' },
    })
    const dismiss = wrapper.get('[data-testid="notice-dismiss"]')

    expect(dismiss.attributes('aria-label')).toBe('Dismiss notice')
    await dismiss.trigger('click')
    expect(wrapper.emitted('dismiss')).toHaveLength(1)
  })

  it('ProgressBar is decorative: the caller’s status text carries the state', () => {
    const wrapper = mountWith(ProgressBar)

    expect(wrapper.attributes('aria-hidden')).toBe('true')
    expect(wrapper.classes()).toContain('ds-progress-bar')
    expect(wrapper.classes()).toContain('bg-accent')
  })

  it('ScanFailureBanner states the failure, the fallback and one Rescan action', async () => {
    const wrapper = mountWith(ScanFailureBanner)
    const button = wrapper.get('button')

    expect(wrapper.attributes('role')).toBe('alert')
    expect(wrapper.get('strong').text()).toBe('The last scan did not finish.')
    expect(wrapper.text()).toContain('Counts below are from the scan before it.')
    expect(button.text()).toBe('Rescan')
    expect(wrapper.classes()).toContain('ds-no-drag')

    await button.trigger('click')
    expect(wrapper.emitted('rescan')).toHaveLength(1)
  })

  it('ScanFailureBanner takes the copy the shell has for this failure', () => {
    const wrapper = mountWith(ScanFailureBanner, {
      props: { detail: 'Counts are stale.', rescanLabel: 'Try again' },
    })

    expect(wrapper.text()).toContain('Counts are stale.')
    expect(wrapper.get('button').text()).toBe('Try again')
  })
})

describe('the rail', () => {
  beforeEach(() => {
    localStorage.clear()
    const sidebar = useSidebarStore()
    if (sidebar.isCollapsed) sidebar.toggle()
  })

  const mountShell = async (): Promise<VueWrapper> => {
    const router = await routerAt('/skills')
    const Shell = defineComponent({
      components: { Sidebar, SidebarBrand, SidebarGroup, SidebarItem },
      template: `
        <Sidebar nav-label="Sections">
          <template #brand><SidebarBrand name="Harnspace" /></template>
          <SidebarGroup label="Inventory">
            <SidebarItem to="/skills"><template #icon><span /></template>Skills</SidebarItem>
          </SidebarGroup>
        </Sidebar>
      `,
    })
    return mountWith(Shell, { global: { plugins: [router] } })
  }

  it('keeps a section current under its child route, and only that section', async () => {
    const router = await routerAt('/skills/deploy')
    const Rows = defineComponent({
      components: { SidebarItem },
      template: `
        <div>
          <SidebarItem to="/dashboard">Dashboard</SidebarItem>
          <SidebarItem to="/skills">Skills</SidebarItem>
        </div>
      `,
    })
    const wrapper = mountWith(Rows, { global: { plugins: [router] } })
    const links = wrapper.findAll('a')

    expect(links[1]?.attributes('aria-current')).toBe('page')
    expect(links[0]?.attributes('aria-current')).toBeUndefined()
  })

  it('starts at 280 and collapses to the rail with ⌘\\, persisting the answer', async () => {
    const wrapper = await mountShell()
    const aside = wrapper.get('aside')

    expect(aside.classes()).toContain('w-sidebar')
    expect(aside.classes()).not.toContain('w-rail')

    window.dispatchEvent(new KeyboardEvent('keydown', { metaKey: true, code: 'Backslash' }))
    await nextTick()

    expect(aside.classes()).toContain('w-rail')
    expect(aside.classes()).toContain('pt-rail-top')
    expect(localStorage.getItem(SIDEBAR_RAIL_STORAGE_KEY)).toBe('true')
    expect(wrapper.get('a').attributes('aria-current')).toBe('page')
    expect(wrapper.get('a > span:last-child').classes()).toContain('sr-only')
  })

  it('leaves 24px below the header when open and the old 16px in the rail', async () => {
    const wrapper = await mountShell()
    const nav = wrapper.get('nav')

    expect(nav.classes()).toContain('mt-6')

    useSidebarStore().toggle()
    await nextTick()

    expect(nav.classes()).toContain('mt-4')
  })

  it('gives each group air above and below its label', () => {
    const wrapper = mountWith(SidebarGroup, {
      props: { label: 'Inventory' },
      slots: { default: '<div>Row</div>' },
    })

    expect(wrapper.classes()).toContain('pb-4')
    expect(wrapper.get('p').classes()).toContain('pb-1.5')
  })

  it('keeps the label in the accessibility tree in the rail', async () => {
    const wrapper = await mountShell()
    const sidebar = useSidebarStore()
    sidebar.toggle()
    await nextTick()

    expect(wrapper.get('a').text()).toContain('Skills')
    expect(wrapper.text()).toContain('Harnspace')
  })

  it('turns the footer action into the rail’s circle while keeping its name', async () => {
    const Shell = defineComponent({
      components: { Sidebar, SidebarFooter },
      template: `
        <Sidebar nav-label="Sections">
          <template #footer>
            <SidebarFooter
              status="Scanned 2 minutes ago"
              action-label="Rescan"
              action-title="Rescan skills"
            />
          </template>
        </Sidebar>
      `,
    })
    const wrapper = mountWith(Shell)
    const action = wrapper.get('[title="Rescan skills"]')

    expect(wrapper.get('p').classes()).not.toContain('sr-only')
    expect(action.classes()).toContain('w-full')
    expect(action.classes()).toContain('h-control-lg')

    useSidebarStore().toggle()
    await nextTick()

    expect(wrapper.get('aside').classes()).toContain('w-rail')
    expect(wrapper.get('p').classes()).toContain('sr-only')
    expect(action.classes()).toContain('size-control-xl')
    expect(action.classes()).toContain('rounded-pill')
    expect(action.text()).toBe('Rescan')
  })

  it('leaves the page alone for other shortcuts', async () => {
    const wrapper = await mountShell()
    window.dispatchEvent(new KeyboardEvent('keydown', { metaKey: true, code: 'KeyK' }))
    await flushPromises()

    expect(wrapper.get('aside').classes()).toContain('w-sidebar')
  })

  it('remembers the rail across launches', async () => {
    const first = useSidebarStore()
    first.toggle()
    await nextTick()

    setActivePinia(createPinia())
    expect(useSidebarStore().isCollapsed).toBe(true)
  })

  it('puts the restore control on the page header’s breadcrumb line only in the rail', async () => {
    const header = mountWith(PageHeader, { props: { title: 'Skills' } })

    expect(header.find('[aria-label="Show sidebar"]').exists()).toBe(false)

    const sidebar = useSidebarStore()
    sidebar.toggle()
    await nextTick()

    const restore = header.get('[aria-label="Show sidebar"]')
    expect(restore.attributes('type')).toBe('button')

    await restore.trigger('click')
    expect(header.find('[aria-label="Show sidebar"]').exists()).toBe(false)
  })

  it('ships one restore control for the page header and a screen’s own header', async () => {
    const restore = mountWith(SidebarRestore)

    expect(restore.find('button').exists()).toBe(false)

    useSidebarStore().toggle()
    await nextTick()

    const button = restore.get('button[aria-label="Show sidebar"]')
    expect(button.classes()).toContain('ds-interactive')
    expect(button.classes()).toContain('ds-no-drag')

    await button.trigger('click')
    expect(restore.find('button').exists()).toBe(false)
  })
})

describe('the ported set', () => {
  const renderCases = [
    { component: AppLogo, options: {} },
    { component: Button, options: { slots: { default: 'Install' } } },
    { component: Card, options: { props: { title: 'Card' }, slots: { default: 'Body' } } },
    {
      component: CountCard,
      options: { props: { label: 'Skills', value: 12, caption: 'across 5 agents' } },
    },
    { component: Dialog, options: { props: { open: false }, slots: { default: 'Body' } } },
    {
      component: EmptyState,
      options: {
        slots: {
          icon: '<span />',
          title: 'Nothing here',
          description: 'Nothing was found.',
        },
      },
    },
    {
      component: FormRow,
      options: { props: { label: 'Theme', hint: 'Light, dark or system.' }, slots: { default: '<span />' } },
    },
    { component: IconTile, options: { slots: { default: '<span />' } } },
    { component: Input, options: { props: { modelValue: '' } } },
    { component: ListRow, options: { props: { to: '/skills' }, slots: { name: 'deploy' } } },
    { component: Menu, options: { slots: { default: '<button type="button">Reveal</button>' } } },
    { component: MenuItem, options: { slots: { default: 'Reveal' } } },
    { component: Notice, options: { slots: { default: 'Warning' } } },
    { component: PageHeader, options: { props: { title: 'Skills' } } },
    { component: Pill, options: { slots: { default: 'Installation present' } } },
    { component: ProgressBar, options: {} },
    { component: SearchField, options: { props: { modelValue: '' } } },
    { component: Select, options: { props: { modelValue: 'system' }, slots: { default: '<option>System</option>' } } },
    {
      component: Sidebar,
      options: { slots: { brand: '<div>Harnspace</div>', default: '<div>Row</div>', footer: '<div>Rescan</div>' } },
    },
    { component: SidebarBrand, options: { props: { name: 'Harnspace' }, slots: { default: '<span />' } } },
    { component: SidebarFooter, options: { props: { status: 'Scanned just now', actionLabel: 'Rescan' } } },
    { component: SidebarGroup, options: { props: { label: 'Inventory' }, slots: { default: '<div>Row</div>' } } },
    {
      component: SidebarItem,
      options: { props: { to: '/skills' }, slots: { icon: '<span />', default: 'Skills' } },
    },
    { component: StatusLabel, options: { slots: { default: 'Managed' } } },
    { component: SkillStatus, options: { props: { status: 'managed' } } },
  ] as const

  it.each(['light', 'dark'])('renders every ported component in the %s theme', async (theme) => {
    document.documentElement.dataset.theme = theme
    const router = await routerAt('/skills')

    for (const { component, options } of renderCases) {
      const wrapper = mountWith(component, { ...options, global: { plugins: [router] } })
      expect(wrapper.html().length).toBeGreaterThan(0)
    }
  })
})
