<template>
  <div class="grid h-full place-content-center gap-3 px-9 text-center" data-testid="skills-placeholder">
    <IconTile size="lg" tone="neutral" class="mx-auto">
      <FileText :size="20" :stroke-width="1.5" aria-hidden="true" />
    </IconTile>
    <p class="text-title-3 font-medium text-ink-muted">No skill selected</p>
    <p class="max-w-sm text-small text-ink-subtle">Choose a skill from the list to see where it is installed.</p>
  </div>
</template>

<script setup lang="ts">
import { FileText } from '@lucide/vue'

import IconTile from '../components/ui/IconTile/IconTile.vue'

// The section never auto-selects: `/skills` is the state with nothing chosen,
// and only a row click or an arrow key moves the route (`docs/product/skills-ux.md`).
</script>
