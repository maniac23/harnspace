<template>
  <div class="flex h-screen flex-col overflow-hidden bg-canvas">
    <ApparatusBar :show-rail="false">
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
          Six canonical states apply; <span class="font-medium text-ink-muted">Filter</span> and
          <span class="font-medium text-ink-muted">Write</span> are N/A — Setup has no filter and writes no agent
          file. Disclosure is an extra because F-05 makes reading it a state, not a paragraph. There is no sidebar:
          Setup is one of the two screens the router draws without navigation. Gaps: no shipping Checkbox,
          RadioGroup or indeterminate progress indicator yet; native controls and the shared pulse stand in, and
          Reveal is a no-op.
        </span>
      </template>
    </ApparatusBar>

    <main class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
      <RouterView />
    </main>
  </div>
</template>

<script setup lang="ts">
import { RouterView } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import { useSidebarStore } from '@/stores/sidebar'

import ApparatusBar from '../shared/ApparatusBar.vue'
import { CANONICAL_STATES, EXTRA_STATES } from './state'
import { useSetupPrototypeStore } from './store'

/**
 * The page: apparatus and the content column, with no navigation column. The
 * router already gives Setup `hasNavigation: false`; the prototype draws the
 * same shell so the page header is judged where it really sits.
 */
const store = useSetupPrototypeStore()

/**
 * The shipping PageHeader grows its restore control whenever the rail's
 * persisted state is collapsed. Setup has no rail to restore, so the page opens
 * expanded before first paint rather than drawing a button that leads nowhere.
 */
const sidebar = useSidebarStore()
if (sidebar.isCollapsed) sidebar.toggle()

const select = (id: string): void => store.select(id)
</script>
