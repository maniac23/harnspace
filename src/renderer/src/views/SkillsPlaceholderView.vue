<template>
  <div class="grid h-full place-content-center gap-3 px-9 text-center" data-testid="skills-placeholder">
    <p class="text-title-3 text-ink-muted">No skill selected</p>
    <p class="text-small text-ink-subtle">Choose a skill from the list to see where it is installed.</p>
  </div>
</template>

<script setup lang="ts">
// The section never auto-selects: `/skills` is the state with nothing chosen,
// and only a row click or an arrow key moves the route (`docs/product/skills-ux.md`).
</script>
