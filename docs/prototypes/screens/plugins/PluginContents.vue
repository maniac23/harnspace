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
        v-if="variant === 'chips'"
        class="inline-flex h-6 items-center gap-1.5 rounded-pill bg-canvas px-2.5 text-small text-ink-muted"
      >
        <component :is="ICONS[item.key]" :size="14" :stroke-width="1.5" aria-hidden="true" />
        {{ item.label }}
      </span>
      <span v-else class="inline-flex items-center gap-1 text-small text-ink-muted">
        <component :is="ICONS[item.key]" :size="14" :stroke-width="1.5" aria-hidden="true" />
        {{ item.label }}
      </span>
      <span v-if="variant === 'inline' && index < items.length - 1" class="text-ink-subtle" aria-hidden="true">·</span>
    </template>
  </span>
</template>

<script setup lang="ts">
import { Plug, Sparkles, SquareTerminal, Users, Webhook } from '@lucide/vue'
import { computed } from 'vue'

import { contentCounts, contentsFallback, contentsShortFallback, type PluginContents, type PluginFixture } from './fixtures'

/**
 * What a bundle holds, in the two shapes the screen uses: inline beside the
 * path in a list row, and as filled chips in the detail header. A bundle with
 * nothing inside, an unreadable manifest and a summary-only source each say so
 * in words; none of them renders as an empty chip row.
 */
interface Props {
  plugin: PluginFixture
  variant: 'inline' | 'chips'
}

const props = defineProps<Props>()

const items = computed(() => contentCounts(props.plugin))
const fallback = computed(() =>
  props.variant === 'inline' ? contentsShortFallback(props.plugin) : contentsFallback(props.plugin),
)

const ICONS: Readonly<Record<keyof PluginContents, unknown>> = {
  skills: Sparkles,
  commands: SquareTerminal,
  agents: Users,
  hooks: Webhook,
  mcpServers: Plug,
}
</script>
