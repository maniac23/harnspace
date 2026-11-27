<template>
  <img
    :src="source"
    alt=""
    :style="{ width: `${pixelSize}px`, height: `${pixelSize}px` }"
    class="shrink-0 object-contain"
    aria-hidden="true"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'

import type { AgentId } from '../../../../shared/agents'
import claudeCode from '@/assets/agents/claude-code.svg'
import codexDark from '@/assets/agents/codex-on-dark.svg'
import codexLight from '@/assets/agents/codex-on-light.svg'
import copilotDark from '@/assets/agents/copilot-on-dark.svg'
import copilotLight from '@/assets/agents/copilot-on-light.svg'
import cursorDark from '@/assets/agents/cursor-on-dark.svg'
import cursorLight from '@/assets/agents/cursor-on-light.svg'
import opencode from '@/assets/agents/opencode.svg'
import { useResolvedTheme } from '../../composables/useResolvedTheme'

/**
 * The vendored agent marks, never a lookalike (`docs/design/icons.md`). Three
 * agents publish separate light and dark files, so the mark follows the page's
 * resolved theme rather than a CSS filter; OpenCode and Claude Code have one
 * file each. OpenCode paints a full-bleed chip, so it sits one step below the
 * slot's glyph size. The caller names the mark: the image itself is decorative.
 */
interface Props {
  agent: AgentId
  size?: number
}

const props = withDefaults(defineProps<Props>(), { size: 16 })

const theme = useResolvedTheme()

const MARKS: Readonly<Record<AgentId, { light: string; dark?: string }>> = {
  'claude-code': { light: claudeCode },
  codex: { light: codexLight, dark: codexDark },
  opencode: { light: opencode },
  cursor: { light: cursorLight, dark: cursorDark },
  'copilot-vscode': { light: copilotLight, dark: copilotDark },
}

const source = computed(() => {
  const mark = MARKS[props.agent]
  return theme.value === 'dark' && mark.dark !== undefined ? mark.dark : mark.light
})

const pixelSize = computed(() => (props.agent === 'opencode' ? props.size - 2 : props.size))
</script>
