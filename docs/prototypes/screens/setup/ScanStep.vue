<template>
  <section class="flex flex-col gap-4" aria-label="Initial scan" data-testid="setup-step-scan">
    <Notice v-if="store.selection.length === 0" tone="neutral" data-testid="setup-scan-no-agents">
      No agents are selected, so there is nothing to scan. Finish setup and the Dashboard explains the empty
      inventory; launching an agent once followed by a rescan brings it in.
    </Notice>

    <Card v-else>
      <div class="flex flex-col gap-4" data-testid="setup-scan" :data-phase="scan.phase">
        <template v-if="scan.phase === 'scanning'">
          <p class="text-base-medium text-ink" data-testid="setup-scan-scanning">Scanning…</p>
          <!-- No shipping indeterminate indicator exists: the 2px pulse is the
               prototype pages' shared stand-in, not this screen's new visual. -->
          <span class="h-0.5 w-40 animate-pulse rounded-pill bg-accent" aria-hidden="true" />
          <ul v-if="scan.agentProgress !== undefined" class="flex flex-col gap-2" data-testid="setup-scan-agents">
            <li
              v-for="entry in scan.agentProgress"
              :key="entry.agentId"
              class="flex items-center justify-between gap-3"
            >
              <span class="text-small text-ink">{{ agentNameOf(entry.agentId) }}</span>
              <Pill size="sm" :variant="entry.status === 'read' ? 'ok' : 'neutral'" :dot="entry.status === 'reading'">
                {{ SCAN_STATUS_LABELS[entry.status] }}
              </Pill>
            </li>
          </ul>
          <p v-if="hasPreviousCounts" class="text-small text-ink-muted">
            Agent Hub is reading the selected folders. The counts below are from the last completed scan.
          </p>
          <p v-else class="text-small text-ink-muted">
            Agent Hub is reading the selected folders. Nothing has been counted yet; each dash becomes a count when
            the scan finishes.
          </p>
          <ScanCounts :counts="scan.counts" />
          <div>
            <Button variant="secondary" size="sm" data-testid="setup-scan-cancel" @click="store.cancelScan">
              Cancel scan
            </Button>
          </div>
        </template>

        <template v-else-if="scan.phase === 'idle'">
          <div class="flex flex-col gap-1">
            <p class="text-base-medium text-ink" data-testid="setup-scan-state">No scan has finished yet</p>
            <p class="text-small text-ink-muted">
              The selected folders have not been read. A scan reads files and writes nothing.
            </p>
          </div>
          <ScanCounts :counts="scan.counts" />
          <div>
            <Button data-testid="setup-scan-start" @click="store.startScan">Start scan</Button>
          </div>
        </template>

        <template v-else-if="scan.phase === 'failed'">
          <Notice tone="warning" data-testid="setup-scan-failure">
            <span class="font-medium">The scan failed.</span>
            {{ scan.error }} Your {{ selectionLabel }} and the {{ themeLabel }} theme are kept — nothing you chose is
            lost.
            <template #action>
              <Button variant="secondary" size="sm" data-testid="setup-scan-retry" @click="store.startScan">
                Retry scan
              </Button>
            </template>
          </Notice>
          <p class="text-small text-ink-muted">
            The Dashboard uses the last completed scan until a retry finishes. You can finish now; retrying is not
            required.
          </p>
          <ScanCounts :counts="scan.counts" />
        </template>

        <template v-else-if="scan.phase === 'cancelled'">
          <div class="flex flex-col gap-1">
            <p class="text-base-medium text-ink" data-testid="setup-scan-state">Scan cancelled</p>
            <p class="text-small text-ink-muted">{{ cancelledDescription }}</p>
          </div>
          <ScanCounts :counts="scan.counts" />
          <div>
            <Button variant="secondary" size="sm" data-testid="setup-scan-again" @click="store.startScan">
              Scan again
            </Button>
          </div>
        </template>

        <template v-else>
          <div class="flex flex-col gap-1">
            <p class="text-base-medium text-ink" data-testid="setup-scan-state">{{ finishedCopy.title }}</p>
            <p class="text-small text-ink-muted">{{ finishedCopy.description }}</p>
          </div>

          <ScanCounts :counts="scan.counts" />

          <EmptyState v-if="isScanEmpty" data-testid="setup-scan-nothing">
            <template #icon>
              <FolderSearch :size="20" :stroke-width="1.5" aria-hidden="true" />
            </template>
            <template #title>Nothing was found</template>
            <template #description>
              The scan read every selected folder and found no skills, plugins or MCP servers. Launch an agent once,
              then scan again; the Dashboard will explain the zeroes until then.
            </template>
            <template #action>
              <Button variant="secondary" size="sm" data-testid="setup-scan-rescan" @click="store.startScan">
                Rescan
              </Button>
            </template>
          </EmptyState>

          <div
            v-if="scan.degradation !== undefined"
            class="flex flex-col gap-2 border-l border-status-broken bg-surface-raised px-4 py-3"
            data-testid="setup-scan-unreadable"
          >
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <StatusLabel tone="broken" icon="warning">Not readable</StatusLabel>
              <code class="break-all font-mono text-mono text-ink-muted">{{ scan.degradation.path }}</code>
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <p class="min-w-0 flex-1 text-small text-ink-muted">
                {{ agentNameOf(scan.degradation.agentId) }}’s plugins could not be read. The count is unknown, never
                zero — the dash says so — and the rest of the scan stands.
              </p>
              <Button variant="secondary" size="sm" :title="REVEAL_TITLE">Reveal in Finder</Button>
            </div>
          </div>

          <div
            v-if="scan.broken !== undefined"
            class="flex flex-col gap-2 border-l border-status-broken bg-surface-raised px-4 py-3"
            data-testid="setup-scan-broken"
          >
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <StatusLabel tone="broken" icon="warning">Broken</StatusLabel>
              <code class="font-mono text-mono text-ink-muted">{{ scan.broken.name }}</code>
              <span class="text-small text-ink-subtle">{{ agentNameOf(scan.broken.agentId) }} skill</span>
            </div>
            <p class="text-small text-ink-muted">{{ scan.broken.note }}</p>
            <p class="text-caption text-ink-subtle">
              Broken does not block finishing Setup; it stays visible on Skills.
            </p>
          </div>

          <div v-if="!isScanEmpty">
            <Button variant="secondary" size="sm" data-testid="setup-scan-again" @click="store.startScan">
              Scan again
            </Button>
          </div>
        </template>
      </div>
    </Card>
  </section>
</template>

<script setup lang="ts">
import { FolderSearch } from '@lucide/vue'
import { computed } from 'vue'

import { RESOURCE_KINDS } from '../../../../src/shared/scan'
import Button from '@/components/ui/Button/Button.vue'
import Card from '@/components/ui/Card/Card.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import Pill from '@/components/ui/Pill/Pill.vue'
import StatusLabel from '@/components/ui/StatusLabel/StatusLabel.vue'
import { THEME_OPTIONS } from '@/derive/theme'

import { REVEAL_TITLE } from '../shared/no-ops'
import ScanCounts from './ScanCounts.vue'
import { agentNameOf } from './fixtures'
import { useSetupPrototypeStore } from './store'
import type { AgentScanStatus } from './views'

const SCAN_STATUS_LABELS: Readonly<Record<AgentScanStatus, string>> = {
  read: 'Read',
  reading: 'Reading',
  waiting: 'Waiting',
}

/**
 * The fourth step is the only place a read can start. Disclosure and selection
 * are finished before it, so the notice on step 1 is true; Start scan is an
 * explicit action here, not something a page load did behind the person.
 *
 * Failing, cancelling and finishing all leave the same choices in place: the
 * selection and theme live on the store, not in the scan card, so a failed
 * retry cannot take them with it.
 */
const store = useSetupPrototypeStore()

const scan = computed(() => store.scanFacts)

const hasPreviousCounts = computed(() => RESOURCE_KINDS.some((kind) => scan.value.counts[kind] !== null))

const isScanEmpty = computed(
  () => scan.value.phase === 'finished' && RESOURCE_KINDS.every((kind) => scan.value.counts[kind] === 0),
)

const finishedCopy = computed<{ title: string; description: string }>(() => {
  if (isScanEmpty.value) {
    return {
      title: 'Nothing found',
      description: 'The scan read every selected folder and found nothing to inventory. Nothing on disk changed.',
    }
  }
  if (scan.value.degradation !== undefined) {
    return {
      title: 'Scan finished — one source unreadable',
      description:
        'One kind is unknown rather than empty. The rest of the counts are from this scan, and nothing on disk changed.',
    }
  }
  if (scan.value.broken !== undefined) {
    return {
      title: 'Scan finished — one Broken installation',
      description:
        'The Broken installation is counted and explained below. Counts are from this scan, and nothing on disk changed.',
    }
  }
  return { title: 'Scan finished', description: 'Counts are from this scan. Nothing on disk changed.' }
})

const cancelledDescription = computed(() =>
  hasPreviousCounts.value
    ? 'The last completed scan is what the Dashboard will show. Nothing on disk changed.'
    : 'No scan finished, so every count stays unknown. Nothing on disk changed.',
)

const selectionLabel = computed(
  () => `${store.selection.length} selected ${store.selection.length === 1 ? 'agent' : 'agents'}`,
)

const themeLabel = computed(
  () => THEME_OPTIONS.find((option) => option.value === store.theme)?.label ?? store.theme,
)
</script>
