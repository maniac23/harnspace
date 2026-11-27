<template>
  <button
    type="button"
    role="menuitem"
    :disabled="disabled"
    data-highlight-row
    class="ds-interactive flex h-control-lg w-full items-center rounded-row px-3 text-left text-base text-ink disabled:pointer-events-none disabled:text-ink-subtle"
  >
    <slot />
  </button>
</template>

<script setup lang="ts">
interface Props {
  disabled?: boolean
}

defineProps<Props>()
</script>
