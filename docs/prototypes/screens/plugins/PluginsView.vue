<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- Persistent, not a toast: absence must not read as "you have none of
         these", and it sits above both panes because it qualifies both. -->
    <Notice v-if="warning !== null" tone="warning" class="mx-5 mt-5 mb-5 shrink-0" data-testid="plugins-source-warning">
      {{ warningCopy }}
      <template #action>
        <Button variant="secondary" size="sm" :title="REVEAL_TITLE">Reveal in Finder</Button>
      </template>
    </Notice>

    <div class="flex min-h-0 flex-1">
      <PluginListPane />

      <section
        class="min-w-0 flex-1 overflow-y-auto bg-canvas p-4"
        aria-label="Plugin detail"
        tabindex="-1"
        data-testid="plugins-detail-pane"
      >
        <RouterView />
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterView } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import Notice from '@/components/ui/Notice/Notice.vue'

import { REVEAL_TITLE } from '../shared/no-ops'
import PluginListPane from './PluginListPane.vue'
import { usePluginsPrototypeStore } from './store'

/**
 * The Plugins screen: the list column carries the title, search, source chips
 * and the rows; the detail fills the rest. The source strip is the one thing
 * above both panes. The list and the detail scroll independently.
 *
 * The layout is the screenshot's split, cut to the design system's values: the
 * list column is `size-list-wide` wide (capped at half the split), the rows
 * are cards, and the detail is a card on `canvas`. The plugin detail is
 * `plugins-ux.md`'s; this page draws it so the split and the bundle facts can be
 * judged together.
 */
const store = usePluginsPrototypeStore()

const warning = computed(() => store.warning)

const warningCopy = computed(() => {
  const current = warning.value
  if (current === null) return ''
  const condition = current.reason === 'unreadable' ? 'could not be read' : 'was only partly read'
  return `${current.agentName}’s plugin folder ${condition}, so this list may be missing plugins.`
})
</script>
