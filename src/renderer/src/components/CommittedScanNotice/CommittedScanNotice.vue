<template>
  <Notice
    v-if="refresh.kind === 'failed' || refresh.kind === 'disagrees'"
    tone="broken"
    class="mt-3"
    :data-testid="refresh.kind === 'failed' ? 'committed-refresh-failed' : 'committed-scan-disagrees'"
  >
    {{ notice }}
    <template v-if="refresh.kind === 'failed'" #action>
      <Button variant="secondary" size="sm" class="shrink-0" data-testid="committed-rescan" @click="emit('rescan')">
        Rescan
      </Button>
    </template>
  </Notice>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import type { CommittedScanState } from '../../derive/committed-scan'
import { committedScanNotice } from '../../derive/write-copy'
import Button from '../ui/Button/Button.vue'
import Notice from '../ui/Notice/Notice.vue'

/**
 * The committed sheet's post-write scan line. A failed refresh is persistent and
 * offers Rescan; a successful scan that disagrees with the plan keeps the sheet
 * open without claiming the write's own promise was wrong.
 */
interface Props {
  refresh: CommittedScanState
}

const props = defineProps<Props>()

const emit = defineEmits<{
  rescan: []
}>()

const notice = computed(() => committedScanNotice(props.refresh))
</script>
