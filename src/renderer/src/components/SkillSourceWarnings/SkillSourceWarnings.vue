<template>
  <div class="border-b border-border" data-testid="skills-source-warning">
    <div
      v-for="warning in warnings"
      :key="`${warning.source.agentId}:${warning.source.sourceId}`"
      class="flex items-center gap-(--ah-space-4) px-(--ah-space-6) py-(--ah-space-3) text-small text-text-muted"
    >
      <span class="flex-1">{{ copy(warning) }}</span>
      <SkillSourceReveal :source="warning.source" variant="ghost" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SkillSourceWarning } from '../../derive/skills'
import SkillSourceReveal from '../SkillSourceReveal/SkillSourceReveal.vue'

// A source that was not read whole leaves the rows that were read visible and
// says what is missing above them; it is not a toast, because a message that
// disappears would teach the user the emptiness was real
// (`docs/product/skills-ux.md`).
interface Props {
  warnings: readonly SkillSourceWarning[]
}

defineProps<Props>()

const copy = (warning: SkillSourceWarning): string =>
  `${warning.source.agentName}’s skills folder ${
    warning.reason === 'unreadable' ? 'could not be read' : 'was only partly read'
  }, so this list may be missing skills.`
</script>
