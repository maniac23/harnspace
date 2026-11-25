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
          These are the Plugins screen’s own states. <span class="font-medium text-ink-muted">N/A</span> marks a
          canonical state this screen cannot be in: it has no filter, and it writes nothing. State 7 adds the Broken
          bundle to a clean home and draws two different absences side by side — a manifest that could not be read, and
          a readable bundle with nothing inside. The per-bundle contents counts are a fact this screen asks the scan to
          add; the scan does not carry them yet.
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
import { RouterView, useRoute, useRouter } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'

import ApparatusBar from '../shared/ApparatusBar.vue'
import ShellSidebar from '../shared/ShellSidebar.vue'
import { CANONICAL_STATES, EXTRA_STATES } from './state'
import { usePluginsPrototypeStore } from './store'

/**
 * The page: apparatus, the shell's navigation column, and the screen. The
 * states bar is not part of the app — it is how a reviewer reaches every state
 * of the screen without reproducing the conditions that produce it.
 */
const store = usePluginsPrototypeStore()
const route = useRoute()
const router = useRouter()

const select = (id: string): void => {
  store.select(id)
  // A destination page is not a state: choosing one returns to the screen it
  // belongs to, so every click on the bar lands somewhere comparable. The
  // Dashboard's `?agent=` evidence is cleared with the state.
  if (route.path !== '/plugins') void router.push('/plugins')
  else if (Object.keys(route.query).length > 0) void router.replace('/plugins')
}
</script>
