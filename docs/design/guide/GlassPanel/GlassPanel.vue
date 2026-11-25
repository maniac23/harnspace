<template>
  <div class="guide-glass rounded-card p-4">
    <slot />
  </div>
</template>

<script setup lang="ts">
/**
 * The overlay material the guide shows: a token tint, a token blur and a
 * hairline. The app has no `ds-glass` utility after the port, because its
 * overlays are surfaces rather than a shell costume, so the guide carries the
 * demonstration itself.
 */
</script>

<style scoped src="./GlassPanel.css"></style>
