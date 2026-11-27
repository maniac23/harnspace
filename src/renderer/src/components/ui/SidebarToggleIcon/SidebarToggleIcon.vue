<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <line
      x1="10"
      y1="4"
      x2="10"
      y2="20"
      class="ds-sidebar-icon ease-shell"
      :class="isCollapsed ? '-translate-x-1' : 'translate-x-0'"
    />
  </svg>
</template>

<script setup lang="ts">
/**
 * The sidebar toggle's glyph. One outline, one panel line: the line slides
 * toward the window edge as the column becomes the rail, so the control shows
 * the state instead of swapping between two icons.
 */
interface Props {
  isCollapsed: boolean
  size?: number
  strokeWidth?: number
}

withDefaults(defineProps<Props>(), { size: 22, strokeWidth: 1.5 })
</script>
