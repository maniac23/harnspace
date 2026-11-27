<template>
  <div role="menu" class="w-popover rounded-popover border border-border bg-surface-raised p-1 shadow-popover">
    <RowHighlight role="presentation">
      <slot />
    </RowHighlight>
  </div>
</template>

<script setup lang="ts">
import RowHighlight from '../RowHighlight/RowHighlight.vue'
</script>
