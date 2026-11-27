<template>
  <span class="ds-progress-bar block h-(--ds-space-1) w-full rounded-pill bg-accent" aria-hidden="true" />
</template>

<script setup lang="ts">
/**
 * The indeterminate progress bar: a hairline accent rule that pulses while a
 * scan or a write is running. It is decorative — the caller owns the status text
 * that says what is happening — so it carries no role and no label of its own.
 *
 * The pulse is the one infinite animation `DESIGN.md` permits. It uses the
 * `indeterminate` duration rather than a utility's own timing; reduced motion
 * zeroes that duration, so the full rule paints without movement.
 */
</script>
