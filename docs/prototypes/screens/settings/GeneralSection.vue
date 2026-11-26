<template>
  <section class="flex flex-col gap-3" aria-labelledby="settings-general-heading" data-testid="settings-general-section">
    <div class="flex flex-col gap-1">
      <h2 id="settings-general-heading" class="text-title-2 text-ink">General</h2>
      <p class="text-body text-ink-muted">Theme and read sources. Preferences apply immediately and are remembered.</p>
    </div>

    <Card>
      <div class="divide-y divide-border">
        <FormRow
          label="Theme"
          hint="Applies immediately and is remembered. System follows the appearance macOS reports."
        >
          <div class="w-56">
            <Select
              :model-value="store.theme"
              aria-label="Theme"
              data-testid="settings-theme"
              @update:model-value="store.chooseTheme"
            >
              <option v-for="option in THEME_OPTIONS" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </Select>
          </div>
        </FormRow>

        <FormRow label="Skills folder" hint="~/.agents/skills · read by Codex, OpenCode, Cursor and Copilot">
          <Button variant="secondary" size="md" :title="REVEAL_TITLE" data-testid="settings-reveal-skills">
            Reveal in Finder
          </Button>
        </FormRow>

        <FormRow label="Rescan">
          <template #hint>
            <span v-if="store.facts.scanning === undefined">
              {{
                store.facts.rescanHint ??
                'Counts and statuses are from the last completed scan; a pass in flight is not shown as a result.'
              }}
            </span>
            <span v-else>A pass is in flight. Counts and statuses stay from the last completed scan until it finishes.</span>
          </template>

          <div
            v-if="store.facts.scanning !== undefined"
            role="status"
            class="flex flex-col items-end gap-1.5"
            data-testid="settings-scan-status"
          >
            <span class="font-medium text-ink">Scanning…</span>
            <!-- No shipping indeterminate indicator exists: the 2px pulse is the
                 prototype pages' shared stand-in, not this screen's new visual. -->
            <span class="h-0.5 w-32 animate-pulse rounded-pill bg-accent" aria-hidden="true" />
            <code class="font-mono text-caption text-ink-subtle">{{ store.facts.scanning.progress }}</code>
          </div>
          <Button
            v-else
            variant="secondary"
            size="md"
            :disabled="store.hasNoAgents"
            :title="RESCAN_TITLE"
            data-testid="settings-rescan"
          >
            Rescan now
          </Button>
        </FormRow>
      </div>
    </Card>

    <Notice v-if="store.facts.sourceWarning !== undefined" data-testid="settings-source-warning">
      <span class="font-medium text-ink">One skill source could not be read.</span>
      {{ store.facts.sourceWarning.agentName }}’s
      <code class="font-mono text-mono text-ink-muted">{{ store.facts.sourceWarning.path }}</code>
      is unreadable, so its skill count is unknown, not zero.
      <template #action>
        <Button variant="secondary" size="sm" :title="REVEAL_TITLE">Reveal in Finder</Button>
      </template>
    </Notice>
  </section>
</template>

<script setup lang="ts">
import Button from '@/components/ui/Button/Button.vue'
import Card from '@/components/ui/Card/Card.vue'
import FormRow from '@/components/ui/FormRow/FormRow.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import Select from '@/components/ui/Select/Select.vue'
import { THEME_OPTIONS } from '@/derive/theme'

import { RESCAN_TITLE, REVEAL_TITLE } from '../shared/no-ops'
import { useSettingsPrototypeStore } from './store'

/**
 * General holds the two preferences and the scan control. The theme `Select`
 * is the app's preference, not the review apparatus' palette: the two answer
 * different questions and must not move together.
 */
const store = useSettingsPrototypeStore()
</script>
