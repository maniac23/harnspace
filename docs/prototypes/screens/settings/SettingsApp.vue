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
          Five canonical states apply; <span class="font-medium text-ink-muted">Nothing found</span>,
          <span class="font-medium text-ink-muted">Filter</span> and
          <span class="font-medium text-ink-muted">Broken</span> are N/A — Settings has no skill list and no filter. The
          shipping set has no Checkbox, so native inputs stand in. Reveal, Restore and Delete are no-ops; the restore
          sheet is not drawn, and a failed restore is the notice above the backup it left untouched. The Theme select is
          the app’s preference, not the review’s palette.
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
import { RouterView } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'

import ApparatusBar from '../shared/ApparatusBar.vue'
import ShellSidebar from '../shared/ShellSidebar.vue'
import { CANONICAL_STATES, EXTRA_STATES } from './state'
import { useSettingsPrototypeStore } from './store'

/**
 * The page: apparatus, the shell's navigation column, and the four sections.
 * The states bar is not part of the app — it is how a reviewer reaches every
 * state without reproducing the machine that produces it. The page is taller
 * than one viewport, so a state change returns to the top where the header is.
 */
const store = useSettingsPrototypeStore()

const select = (id: string): void => {
  store.select(id)
  document.querySelector<HTMLElement>('[data-scroller]')?.scrollTo({ top: 0 })
}
</script>
