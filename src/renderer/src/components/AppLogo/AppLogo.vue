<template>
  <div class="grid size-9 shrink-0 place-items-center rounded-row border border-border bg-surface" aria-hidden="true">
    <svg viewBox="240 300 544 424" class="h-auto w-6 text-ink">
      <rect x="240" y="300" width="544" height="110" rx="55" fill="currentColor" />
      <rect x="240" y="457" width="544" height="110" rx="55" fill="currentColor" />
      <rect x="240" y="614" width="380" height="110" rx="55" fill="currentColor" class="text-accent" />
    </svg>
  </div>
</template>

<script setup lang="ts">
/**
 * The sidebar's app mark: concept B, Rows, in the brand slot.
 *
 * The bars take their `viewBox` geometry from `build/AppIcon.icon/Assets/glyph-*`;
 * the plate belongs to the sidebar's brand slot rather than the icon masters,
 * and is drawn with the `surface`/`border` roles. The bars use `text`/`accent`,
 * so `data-theme` swaps light and dark without a second asset (the dark plate
 * stands in for the one macOS supplies). Change the mark in `build/icon.svg`
 * and the glyph masters together with this file (`docs/design/icons.md`).
 *
 * The wordmark beside it names the app, so the mark is decorative.
 */
</script>
