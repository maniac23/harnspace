<template>
  <div class="grid h-full place-content-center gap-3 px-9 text-center" data-testid="plugins-placeholder">
    <IconTile size="lg" tone="neutral" class="mx-auto">
      <Box :size="28" :stroke-width="1.5" aria-hidden="true" />
    </IconTile>
    <p class="text-title-3 font-medium text-ink-muted">No plugin selected</p>
    <p class="max-w-sm text-small text-ink-subtle">
      Choose a plugin from the list to see its manifest and what it contains.
    </p>
  </div>
</template>

<script setup lang="ts">
import { Box } from '@lucide/vue'

import IconTile from '../components/ui/IconTile/IconTile.vue'
</script>
