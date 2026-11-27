<template>
  <div class="flex h-screen flex-col overflow-hidden bg-canvas">
    <ApparatusBar>
      <template #states>
        <Button
          v-for="entry in CANONICAL_STATES"
          :key="entry.id"
          size="sm"
          :variant="entry.id === store.state ? 'default' : 'ghost'"
          :aria-pressed="entry.id === store.state"
          :title="entry.title"
          :data-state="entry.id"
          @click="select(entry.id)"
        >
          {{ entry.label }}
        </Button>
      </template>

      <template #extras>
        <Button
          v-for="entry in EXTRA_STATES"
          :key="entry.id"
          size="sm"
          :variant="entry.id === store.state ? 'default' : 'ghost'"
          :aria-pressed="entry.id === store.state"
          :title="entry.title"
          :data-state="entry.id"
          @click="select(entry.id)"
        >
          {{ entry.label }}
        </Button>
        <span class="text-small text-ink-subtle">
          All eight canonical states apply; none is N/A, because the filter narrows the list and leaves this pane
          unchanged. Selection has three shapes: Selected, Nothing selected and Stale selection. The chips filter by
          status; the field searches names and descriptions. Install and Remove open the sheet in its preview, running,
          failed and committed phases; Restore belongs to Settings → Backups.
        </span>
      </template>
    </ApparatusBar>

    <div class="relative flex min-h-0 flex-1">
      <ShellSidebar :freshness="store.facts.freshness" />

      <main class="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
        <RouterView />

        <!-- Both layers belong to the split, not the window: the target list
             hangs from its control, and the sheet is centred over the list and
             the detail with its scrim stopping at the navigation column. -->
        <InstallTargetsMenu />
        <WriteSheetSurface
          v-if="sheet !== null"
          :scenario="sheet"
          @close="store.closeSheet()"
          @execute="store.runSheet()"
        />
      </main>

      <!-- The palette belongs to the window, not the split: its scrim covers
           the navigation column too, and it stops below the states bar. -->
      <CommandPaletteSurface v-if="store.state === 'palette'" @close="store.select('selected')" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'

import ApparatusBar from '../shared/ApparatusBar.vue'
import ShellSidebar from '../shared/ShellSidebar.vue'
import CommandPaletteSurface from './CommandPaletteSurface.vue'
import InstallTargetsMenu from './InstallTargetsMenu.vue'
import { CANONICAL_STATES, EXTRA_STATES } from './state'
import { useSkillsPrototypeStore } from './store'
import WriteSheetSurface from './WriteSheetSurface.vue'

/**
 * The page: apparatus, the shell's navigation column, and the screen. The
 * states bar is not part of the app — it is how a reviewer reaches every state
 * of the screen without reproducing the conditions that produce it.
 *
 * The keyboard model is the app's and is drawn, not described: `⌘F` reaches the
 * filter, `Esc` does exactly one thing in a fixed order, and an arrow moves the
 * selection with `replace`. The bar sits outside the window, so it stays
 * reachable even while a write sheet covers the split.
 */
const store = useSkillsPrototypeStore()
const route = useRoute()
const router = useRouter()

const sheet = computed(() => store.sheet)

const selectedKey = computed(() => {
  const name = route.params.name
  return typeof name === 'string' && name !== '' ? name : null
})

const select = (id: string): void => {
  store.select(id)
  const target = store.facts.route
  void router.replace(target === null ? { name: 'skills' } : { name: 'skill', params: { name: target } })
}

const filterInput = (): HTMLInputElement | null =>
  document.querySelector<HTMLInputElement>('[data-testid="skills-filter"]')

/**
 * `Esc` is contextual and does exactly one thing. A write sheet owns the
 * keyboard first (and a running write cannot be cancelled); then the palette;
 * then the install target list or an open Installation menu; then the filter
 * if it holds focus; then the selection.
 */
const onKeydown = (event: KeyboardEvent): void => {
  if (store.sheet !== null) {
    if (event.key === 'Escape' && store.sheet.phase !== 'running') {
      event.preventDefault()
      store.closeSheet()
    }
    return
  }

  if (store.state === 'palette') {
    if (event.key === 'Escape') {
      event.preventDefault()
      store.select('selected')
    }
    return
  }

  if (event.key === 'Escape' && store.installTargets !== null) {
    event.preventDefault()
    store.closeInstallTargets()
    return
  }

  if (event.key === 'Escape' && store.openMenu !== null) {
    event.preventDefault()
    store.closeMenu()
    return
  }

  if (event.key === 'Escape' && store.openSkillMenu !== null) {
    event.preventDefault()
    store.closeSkillMenu()
    return
  }

  if (event.metaKey && event.key.toLowerCase() === 'f') {
    const input = filterInput()
    if (input === null) return
    event.preventDefault()
    input.focus()
    input.select()
    return
  }

  if (event.key !== 'Escape') return

  const input = filterInput()
  if (input !== null && document.activeElement === input) {
    event.preventDefault()
    store.clearFilter()
    input.blur()
    return
  }

  if (selectedKey.value !== null) {
    event.preventDefault()
    store.markNothingSelected()
    void router.replace({ name: 'skills' })
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  await router.isReady()
  // The section never selects the first row for the user: `/skills` opens on
  // the placeholder, and only a row click or an arrow moves the route.
  if (route.name === 'skills') store.select('nothing-selected')
})

onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>
