<template>
  <div class="flex flex-col gap-2 px-5 pt-5" data-testid="plugins-source-warning">
    <Notice v-for="warning in warnings" :key="`${warning.agentId}:${warning.sourceId}`" tone="warning">
      {{ copy(warning) }}
      <template #action>
        <Button variant="secondary" size="sm" @click="reveal(warning)">
          <FolderOpen :size="16" :stroke-width="1.5" aria-hidden="true" />
          Reveal in Finder
        </Button>
      </template>
    </Notice>
  </div>
</template>

<script setup lang="ts">
import { FolderOpen } from '@lucide/vue'

import { revealInFinder } from '../../bridge/client'
import type { PluginWarning } from '../../derive/plugins'
import Button from '../ui/Button/Button.vue'
import Notice from '../ui/Notice/Notice.vue'

// A plugin source that was not read whole keeps the rows that were read and
// says what is missing above the split; it is persistent, because a message
// that disappears would teach the user the emptiness was real
// (`docs/product/plugins-ux.md`, States).
interface Props {
  warnings: readonly PluginWarning[]
}

defineProps<Props>()

const copy = (warning: PluginWarning): string =>
  `${warning.agentName}’s plugin folder ${
    warning.reason === 'unreadable' ? 'could not be read' : 'was only partly read'
  }, so this list may be missing plugins.`

const reveal = (warning: PluginWarning): void => {
  void revealInFinder({ kind: 'source', agentId: warning.agentId, sourceId: warning.sourceId })
}
</script>
