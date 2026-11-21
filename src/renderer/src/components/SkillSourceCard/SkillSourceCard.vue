<template>
  <div class="flex flex-col gap-(--ah-space-2) rounded-lg border border-border bg-surface-raised p-(--ah-space-5)">
    <span class="text-small text-text-muted">{{ source.agentName }}</span>
    <code class="text-mono text-text-subtle">{{ source.path }}</code>
    <div class="mt-(--ah-space-2) self-start">
      <SkillSourceReveal :source="source" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SkillSource } from '../../derive/skills'
import SkillSourceReveal from '../SkillSourceReveal/SkillSourceReveal.vue'

// The empty and error states name the same fact — one source, its agent and
// the folder to reveal — so they render the same card.
interface Props {
  source: SkillSource
}

defineProps<Props>()
</script>
