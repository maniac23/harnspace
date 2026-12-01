<template>
  <div v-if="result !== undefined" class="flex flex-col gap-1" data-testid="write-verified">
    <StatusLabel tone="neutral" icon="check">{{ VERIFIED_LABEL }}</StatusLabel>
    <p class="text-small text-ink-subtle" data-testid="write-verified-result">
      <span v-if="result.kind === 'absent'" data-testid="write-verified-absence">
        Target absent — nothing from this write remains.
      </span>
      <template v-else>
        The written tree matched its SHA-256 tree hash
        <span class="font-mono text-mono break-words" data-testid="write-verified-hash">{{ shownHash }}</span>.
        <button
          type="button"
          class="ds-interactive ml-1 rounded-sm text-ink-muted underline underline-offset-2 hover:text-ink"
          :aria-expanded="revealed"
          data-testid="write-verified-reveal"
          @click="revealed = !revealed"
        >
          {{ revealed ? 'Hide full hash' : 'Show full hash' }}
        </button>
      </template>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import type { WritePlan } from '../../../../shared/write'
import { shortTreeHash, VERIFIED_LABEL, verifiedResult } from '../../derive/write-copy'
import StatusLabel from '../ui/StatusLabel/StatusLabel.vue'

/**
 * The terminal `verified` journal state, made visible (`skills-ux.md`, Install).
 * A committed write is not merely committed: the executor matched the result
 * against the plan's expected outcome. Install and a writing restore show the
 * tree hash, truncated with the full digest one reveal away; a remove and the
 * undo of a create show the verified absence.
 */
interface Props {
  plan: WritePlan
}

const props = defineProps<Props>()

const revealed = ref(false)
const result = computed(() => verifiedResult(props.plan))
const shownHash = computed(() => {
  const verified = result.value
  if (verified?.kind !== 'tree') return ''
  return revealed.value ? verified.hash : shortTreeHash(verified.hash)
})
</script>
