<template>
  <span>
    <template v-if="precedencePath !== undefined">
      Not loaded — the copy at
      <span class="font-mono text-mono break-words">{{ precedencePath }}</span>
      takes precedence<template v-if="copyPath !== undefined">
        over <span class="font-mono text-mono break-words">{{ copyPath }}</span></template
      >.
    </template>
    <template v-else-if="copyPath !== undefined">
      Not loaded — a later source holds this name. This copy is at
      <span class="font-mono text-mono break-words">{{ copyPath }}</span>.
    </template>
    <template v-else>Not loaded — a later source holds this name</template>
  </span>
</template>

<script setup lang="ts">
import type { HomePath } from '../../../../shared/scan'

/**
 * The one caption for a Shadowed Installation (`docs/product/skills-ux.md`,
 * `plugins-ux.md`, `mcp-ux.md`). It names the copy the agent actually loads,
 * and the MCP drill-down also names the hidden copy because that panel is the
 * only place the two paths meet.
 */
interface Props {
  precedencePath?: HomePath
  copyPath?: HomePath
}

defineProps<Props>()
</script>
