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
          Seven canonical states apply; only <span class="font-medium text-ink-muted">Write</span> is N/A, because
          plugins are read-only. Selection has three shapes: Selected, Nothing selected and Stale selection. The list
          clamps a long description; the detail wraps it whole. Contents and Last modified are the scan facts
          ADR-0015 adds; the scan does not carry them yet. The manifest preview is the three fields it does carry.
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
import { onMounted, onUnmounted, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import { AGENT_IDS, type AgentId } from '../../../../src/shared/agents'
import Button from '@/components/ui/Button/Button.vue'

import ApparatusBar from '../shared/ApparatusBar.vue'
import ShellSidebar from '../shared/ShellSidebar.vue'
import { CANONICAL_STATES, EXTRA_STATES } from './state'
import { usePluginsPrototypeStore } from './store'
import type { PluginRoute } from './views'

/**
 * The page: apparatus, the shell's navigation column, and the screen. The
 * states bar is not part of the app — it is how a reviewer reaches every state
 * of the screen without reproducing the conditions that produce it.
 *
 * The keyboard model is the app's and is drawn, not described: `⌘F` reaches the
 * filter, and `Esc` clears it first, then the selection. The bar sits outside
 * the window, so it stays reachable while the detail is scrolled.
 */
const store = usePluginsPrototypeStore()
const route = useRoute()
const router = useRouter()

const isAgentId = (value: string): value is AgentId => (AGENT_IDS as readonly string[]).includes(value)

const paramsFor = (target: PluginRoute) => ({
  agent: target.agentId,
  name: target.name,
  ...(target.version === undefined ? {} : { version: target.version }),
})

const select = (id: string): void => {
  store.select(id)
  const target = store.facts.route
  void router.replace(target === null ? { name: 'plugins' } : { name: 'plugin', params: paramsFor(target) })
}

const filterInput = (): HTMLInputElement | null =>
  document.querySelector<HTMLInputElement>('[data-testid="plugins-filter"]')

/**
 * `Esc` is contextual and does exactly one thing: the filter if it holds focus,
 * then the selection.
 */
const onKeydown = (event: KeyboardEvent): void => {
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

  if (route.name === 'plugin') {
    event.preventDefault()
    store.markNothingSelected()
    void router.replace({ name: 'plugins' })
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  await router.isReady()

  const namedAgent = route.query.agent
  if (route.name === 'plugin') {
    store.select('selected')
    return
  }

  if (typeof namedAgent === 'string' && isAgentId(namedAgent)) {
    // A prototype-only query narrows the list by agent and leaves the detail
    // on its placeholder. The app's Dashboard link goes to a bundle's detail;
    // this frame exists to judge the agent chip on its own.
    store.select('nothing-selected')
    store.focusAgent(namedAgent)
    return
  }

  // The prototype opens on the selected layout so the split is judged whole.
  // The app's own entry may still open on the placeholder; that is state 2 of
  // the extras, one click away.
  store.select('selected')
  const target = store.facts.route
  if (target !== null) void router.replace({ name: 'plugin', params: paramsFor(target) })
})

onUnmounted(() => window.removeEventListener('keydown', onKeydown))

watch(
  () => route.query.agent,
  (agentId) => {
    if (typeof agentId === 'string' && isAgentId(agentId)) store.focusAgent(agentId)
  },
)
</script>
