<template>
  <span v-if="items.length === 0" class="text-small text-ink-muted" data-testid="plugin-contents-fallback">
    {{ fallback }}
  </span>

  <span
    v-else
    class="flex flex-wrap"
    :class="variant === 'chips' ? 'gap-1.5' : 'items-center gap-x-1.5 gap-y-1'"
    data-testid="plugin-contents"
  >
    <template v-for="(item, index) in items" :key="item.key">
      <span
        class="inline-flex items-center gap-1 text-small text-ink-muted"
        :class="variant === 'chips' ? 'h-6 gap-1.5 rounded-pill bg-canvas px-2.5' : ''"
      >
        <component :is="ICONS[item.key]" :size="14" :stroke-width="1.5" aria-hidden="true" />
        {{ item.label }}
      </span>
      <span v-if="variant === 'inline' && index < items.length - 1" class="text-ink-subtle" aria-hidden="true">·</span>
    </template>
  </span>
</template>

<script setup lang="ts">
import { Plug, Sparkles, SquareTerminal, Users, Webhook } from '@lucide/vue'
import { computed, type Component } from 'vue'

import type { PluginContents } from '../../../../shared/scan'
import { contentCounts, contentsFallback, contentsShortFallback } from '../../derive/plugin-contents'
import type { PluginRow } from '../../derive/plugins'

// What a bundle holds, in the two shapes the screen uses: inline beside the
// path in a list row, and as filled chips in the detail header. The detail's
// sentence is longer than the row's, because the detail has room to say what
// the absence means (`docs/product/plugins-ux.md`).
interface Props {
  plugin: PluginRow
  variant: 'inline' | 'chips'
}

const props = defineProps<Props>()

const items = computed(() => contentCounts(props.plugin))
const fallback = computed(() =>
  props.variant === 'inline' ? contentsShortFallback(props.plugin) : contentsFallback(props.plugin),
)

const ICONS: Readonly<Record<keyof PluginContents, Component>> = {
  skills: Sparkles,
  commands: SquareTerminal,
  agents: Users,
  hooks: Webhook,
  mcpServers: Plug,
}
</script>
