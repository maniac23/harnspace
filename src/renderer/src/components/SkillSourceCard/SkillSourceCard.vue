<template>
  <div class="flex flex-col gap-2 rounded-card border border-border bg-surface-raised p-4">
    <span class="text-small text-ink-muted">{{ source.agentName }}</span>
    <code class="font-mono text-mono break-all text-ink-subtle">{{ source.path }}</code>
    <div class="mt-1 self-start">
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
