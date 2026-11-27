<template>
  <RowHighlight role="presentation">
    <button
      v-for="target in targets"
      :key="target.agentId"
      type="button"
      role="menuitem"
      data-highlight-row
      class="flex w-full flex-col gap-(--ah-space-1) rounded-row px-(--ah-space-3) py-(--ah-space-2) text-left text-base text-text aria-disabled:text-text-subtle"
      :aria-disabled="!target.isAvailable"
      :disabled="!target.isAvailable"
      :data-testid="testId"
      :data-agent-id="target.agentId"
      @click="emit('select', target)"
    >
      <span>{{ target.name }}</span>
      <span class="font-mono text-mono text-text-subtle">{{ target.path }}</span>
    </button>
  </RowHighlight>
</template>

<script setup lang="ts">
import type { InstallTarget } from '../../derive/install'
import RowHighlight from '../ui/RowHighlight/RowHighlight.vue'

/**
 * The writable agents a skill can go into, as `skills-ux.md` lists them: the
 * agent's name and its resolved skills path, with an unavailable agent shown
 * disabled rather than hidden, because its path is the explanation.
 *
 * Both entry points render this — the toolbar's `Install skill…` popover and an
 * Installation row's `Install to another agent…` — so the target a user picks
 * reads the same, and the test id names which menu it came from.
 */
interface Props {
  readonly targets: readonly InstallTarget[]
  readonly testId: string
}

defineProps<Props>()

const emit = defineEmits<{ select: [target: InstallTarget] }>()
</script>
