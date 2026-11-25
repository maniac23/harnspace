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
          These are the Dashboard’s own states. <span class="font-medium text-ink-muted">N/A</span> marks a canonical
          state this screen cannot be in.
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
import { useDashboardPrototypeStore } from './store'

/**
 * The page: apparatus, the shell's navigation column, and the screen. The
 * states bar is not part of the app — it is how a reviewer reaches every state
 * of the screen without reproducing the conditions that produce it.
 */
const store = useDashboardPrototypeStore()
const route = useRoute()
const router = useRouter()

const select = (id: string): void => {
  store.select(id)
  // A destination page is not a state: choosing one returns to the screen it
  // belongs to, so every click on the bar lands somewhere comparable.
  if (route.path !== '/dashboard') void router.push('/dashboard')
}
</script>
