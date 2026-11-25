<template>
  <dialog
    ref="el"
    class="m-auto max-h-none max-w-none border-0 bg-transparent p-0 text-ink backdrop:bg-scrim"
    @close="onClose"
    @click="onBackdrop"
  >
    <div
      class="w-sheet max-w-[calc(100vw-2rem)] overflow-hidden rounded-sheet border border-border bg-surface-raised shadow-sheet"
    >
      <div v-if="$slots.title" class="px-5 pb-2 pt-5 text-title-3 text-ink">
        <slot name="title" />
      </div>
      <div class="px-5 pb-5 text-base text-ink-muted">
        <slot />
      </div>
      <footer v-if="$slots.footer" class="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
        <slot name="footer" />
      </footer>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'

/**
 * A native `<dialog>`: Esc, the focus trap and the top layer come from the
 * platform. `v-model:open` is the only state; the element follows it, and a
 * platform close (Esc) writes back through `@close`.
 *
 * The backdrop click closes only when the click's target is the dialog itself —
 * the sheet fills its own area, so a click inside never reaches this branch.
 */
const open = defineModel<boolean>('open', { default: false })

const el = ref<HTMLDialogElement | null>(null)

watch(open, async (isOpen) => {
  await nextTick()
  const dialog = el.value
  if (!dialog) return
  if (isOpen && !dialog.open) dialog.showModal()
  if (!isOpen && dialog.open) dialog.close()
})

// The watcher handles later changes; an initial `open` has no change to see.
onMounted(() => {
  if (open.value && el.value && !el.value.open) el.value.showModal()
})

const onClose = (): void => {
  open.value = false
}

const onBackdrop = (event: MouseEvent): void => {
  if (event.target === el.value) open.value = false
}
</script>
