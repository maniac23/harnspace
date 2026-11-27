<template>
  <div class="flex flex-col gap-2 px-5 pt-5" data-testid="skills-source-warning">
    <Notice v-for="warning in warnings" :key="`${warning.source.agentId}:${warning.source.sourceId}`" tone="warning">
      {{ copy(warning) }}
      <template #action>
        <SkillSourceReveal :source="warning.source" variant="ghost" />
      </template>
    </Notice>
  </div>
</template>

<script setup lang="ts">
import type { SkillSourceWarning } from '../../derive/skills'
import SkillSourceReveal from '../SkillSourceReveal/SkillSourceReveal.vue'
import Notice from '../ui/Notice/Notice.vue'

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
