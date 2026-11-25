<template>
  <component :is="AGENT_GLYPHS[props.agent]" :size="props.size" :stroke-width="1.5" aria-hidden="true" />
</template>

<script setup lang="ts">
import { Bot, Box, Braces, Sparkles, SquareTerminal } from '@lucide/vue'

import type { AgentId } from '../../../../src/shared/agents'

/**
 * A stand-in for an agent's mark. The shipping app draws the vendored SVG
 * trademarks in `src/renderer/src/assets/agents/` with their `-on-light` and
 * `-on-dark` variants; the prototype is judged on composition, so it uses a
 * glyph to identify each of the same five agents instead of shipping someone
 * else's artwork in a docs page.
 */
interface Props {
  agent: AgentId
  size?: number
}

const props = withDefaults(defineProps<Props>(), { size: 14 })

const AGENT_GLYPHS = {
  'claude-code': Sparkles,
  codex: SquareTerminal,
  opencode: Braces,
  cursor: Box,
  'copilot-vscode': Bot,
} as const satisfies Record<AgentId, unknown>
</script>
