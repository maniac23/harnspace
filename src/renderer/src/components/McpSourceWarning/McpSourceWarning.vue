<template>
  <Notice tone="warning" data-testid="mcp-warning">
    {{ message }}
    <template #action>
      <Button variant="secondary" size="sm" data-testid="mcp-warning-reveal" @click="reveal">
        <FolderOpen :size="16" :stroke-width="1.5" aria-hidden="true" />
        Reveal in Finder
      </Button>
    </template>
  </Notice>
</template>

<script setup lang="ts">
import { FolderOpen } from '@lucide/vue'
import { computed } from 'vue'

import { revealInFinder } from '../../bridge/client'
import type { McpWarning } from '../../derive/mcp'
import Button from '../ui/Button/Button.vue'
import Notice from '../ui/Notice/Notice.vue'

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
