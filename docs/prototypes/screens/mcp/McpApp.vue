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
          :disabled="entry.isNotApplicable === true"
          :title="entry.title"
          :data-state="entry.isNotApplicable === true ? undefined : entry.id"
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
          Seven canonical states apply; only <span class="font-medium text-ink-muted">Write</span> is N/A, because MCP
          is read-only. The filter is this issue’s addition. A transport, an em dash and Unknown are three different
          cells; copy success and failure are both drawn.
        </span>
      </template>
    </ApparatusBar>

    <div class="flex min-h-0 flex-1">
      <ShellSidebar :freshness="store.facts.freshness" />

      <main class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
        <RouterView />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'

import ApparatusBar from '../shared/ApparatusBar.vue'
import ShellSidebar from '../shared/ShellSidebar.vue'
import { CANONICAL_STATES, EXTRA_STATES } from './state'
import { useMcpPrototypeStore } from './store'
import { stateForRoute } from './views'

/**
 * The page: apparatus, the shell's navigation column, and the screen. The
 * states bar is not part of the app — it is how a reviewer reaches every state
 * of the screen without reproducing the conditions that produce it.
 *
 * The route is the selection: `/mcp` is the table and `/mcp/:name` is the
 * drill-down. Selecting a state may also select a route, so the bar and the URL
 * never disagree about which entry is open. `⌘F` reaches the filter and `Esc`
 * clears it first, then leaves the drill-down; both replace history.
 */
const store = useMcpPrototypeStore()
const route = useRoute()
const router = useRouter()

const select = (id: string): void => {
  store.select(id)
  const target = store.facts.route
  void router.replace(target === null ? { name: 'mcp' } : { name: 'mcp-detail', params: { name: target.name } })
}

const filterInput = (): HTMLInputElement | null =>
  document.querySelector<HTMLInputElement>('[data-testid="mcp-filter"]')

const onKeydown = (event: KeyboardEvent): void => {
  if (event.metaKey && event.key.toLowerCase() === 'f') {
    const input = filterInput()
    if (input === null) return
    event.preventDefault()
    input.focus()
    input.select()
    return
  }

  if (event.metaKey && event.key === '[' && route.name === 'mcp-detail') {
    event.preventDefault()
    store.clearCopyFeedback()
    void router.replace({ name: 'mcp' })
    return
  }

  if (event.key !== 'Escape') return

  const input = filterInput()
  if (route.name === 'mcp' && (store.filter.trim() !== '' || store.state === 'filter-empty')) {
    event.preventDefault()
    store.clearFilter()
    input?.blur()
    return
  }

  if (route.name === 'mcp-detail') {
    event.preventDefault()
    store.clearCopyFeedback()
    void router.replace({ name: 'mcp' })
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  await router.isReady()

  if (route.name !== 'mcp-detail') return
  const key = String(route.params.name ?? '')
  // A direct URL still opens with the scan the fixture describes; the table
  // state's own bar entry remains one click away.
  store.select(stateForRoute(key))
})

onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>
