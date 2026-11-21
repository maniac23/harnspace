<template>
  <div
    class="flex items-center gap-(--ah-space-3) border border-border border-l-2 border-l-status-drifted bg-surface px-(--ah-space-4) py-(--ah-space-3) text-small text-text-muted"
    data-testid="mcp-warning"
  >
    <TriangleAlert class="size-(--ah-type-caption-size) shrink-0 text-status-drifted" aria-hidden="true" />
    <span>{{ message }}</span>
    <span class="flex-1" />
    <Button variant="secondary" size="sm" data-testid="mcp-warning-reveal" @click="reveal">Reveal in Finder</Button>
  </div>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'

import { revealInFinder } from '../../bridge/client'
import Button from '../ui/Button/Button.vue'
import type { McpWarning } from '../../derive/mcp'

/**
 * A source that was not read whole (`docs/product/mcp-ux.md`): the column is
 * unknown or short, not empty. The strip is persistent, so absence never reads
 * as "you have none of these".
 */
interface Props {
  warning: McpWarning
}

const props = defineProps<Props>()

const message = computed(() => {
  const isUnreadable = props.warning.reason === 'unreadable'
  return `${props.warning.source.agentName}’s MCP configuration ${
    isUnreadable ? 'could not be read' : 'was only partly read'
  }, so that column is ${isUnreadable ? 'unknown' : 'incomplete'} rather than empty.`
})

const reveal = (): void => {
  void revealInFinder({
    kind: 'source',
    agentId: props.warning.source.agentId,
    sourceId: props.warning.source.sourceId,
  })
}
</script>
