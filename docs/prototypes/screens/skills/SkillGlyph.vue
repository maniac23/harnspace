<template>
  <component :is="GLYPHS[props.icon]" :size="props.size" :stroke-width="1.5" aria-hidden="true" />
</template>

<script setup lang="ts">
import { ArrowLeftRight, Clock, Code, Component, FileText, Upload } from '@lucide/vue'

import type { SkillIcon } from './fixtures'

/**
 * A skill's tile glyph. The prototype picks one per fixture so the list can be
 * scanned by shape; the app has no such field, and a real row would use the
 * same glyph for every skill until the scan learns a kind. This is composition,
 * not a new visual: every glyph is Lucide's.
 */
interface Props {
  icon: SkillIcon
  size?: number
}

const props = withDefaults(defineProps<Props>(), { size: 16 })

const GLYPHS = {
  file: FileText,
  code: Code,
  upload: Upload,
  component: Component,
  swap: ArrowLeftRight,
  clock: Clock,
} as const satisfies Record<SkillIcon, unknown>
</script>
