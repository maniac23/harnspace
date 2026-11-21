<template>
  <Button :variant="variant" size="sm" data-testid="skills-reveal" @click="reveal">Reveal in Finder</Button>
</template>

<script setup lang="ts">
import type { SkillSource } from '../../derive/skills'
import { revealInFinder } from '../../bridge/client'
import Button from '../ui/Button/Button.vue'
import type { ButtonVariants } from '../ui/Button/variants'

// An identity, never a path: main decides where Finder lands, so a source that
// has moved or gone is a refusal rather than a stale absolute path.
interface Props {
  source: SkillSource
  variant?: ButtonVariants['variant']
}

const props = withDefaults(defineProps<Props>(), { variant: 'secondary' })

const reveal = (): void => {
  void revealInFinder({ kind: 'source', agentId: props.source.agentId, sourceId: props.source.sourceId })
}
</script>
