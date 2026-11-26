<template>
  <section
    class="flex flex-col gap-3 border-t border-border pt-7"
    aria-labelledby="settings-about-heading"
    data-testid="settings-about-section"
  >
    <div class="flex flex-col gap-1">
      <h2 id="settings-about-heading" class="text-title-2 text-ink">About</h2>
      <p class="text-body text-ink-muted">Version, diagnostics and the first-run disclosure.</p>
    </div>

    <Card>
      <div class="divide-y divide-border">
        <FormRow label="Version" hint="Agent Hub">
          <span class="font-mono text-mono text-ink-muted" data-testid="settings-version">{{ APP_VERSION }}</span>
        </FormRow>

        <FormRow label="Diagnostics">
          <template #hint>
            Copy diagnostics puts the app’s versions, this session’s state and scan summary, failed writes and the last
            500 lines of the local log on the clipboard. The log lives at
            <code class="font-mono text-mono text-ink-subtle">~/Library/Logs/Agent Hub/main.log</code>, is bounded and
            rotated, and nothing leaves this Mac. There is no diagnostics screen and no setting to change any of this.
          </template>

          <div class="flex flex-col items-end gap-1.5">
            <Button variant="secondary" size="lg" data-testid="settings-copy-diagnostics" @click="store.copyDiagnostics()">
              Copy diagnostics
            </Button>
            <p
              v-if="store.diagnosticsResult === 'copied'"
              role="status"
              class="text-small text-ink-muted"
              data-testid="settings-diagnostics-copied"
            >
              Copied to the clipboard.
            </p>
            <p
              v-else-if="store.diagnosticsResult === 'failed'"
              role="alert"
              class="text-small text-status-broken"
              data-testid="settings-diagnostics-failed"
            >
              Diagnostics could not be copied. Try again.
            </p>
          </div>
        </FormRow>

        <FormRow
          label="Setup"
          hint="The first-run disclosure: the folders Agent Hub reads, which agents are scanned, the theme, and one scan. Running it again changes nothing on disk."
        >
          <Button as-child variant="secondary" size="lg" data-testid="settings-run-setup">
            <a href="../setup/#/setup/1?restart=1">Run setup again</a>
          </Button>
        </FormRow>
      </div>
    </Card>
  </section>
</template>

<script setup lang="ts">
import Button from '@/components/ui/Button/Button.vue'
import Card from '@/components/ui/Card/Card.vue'
import FormRow from '@/components/ui/FormRow/FormRow.vue'

import { useSettingsPrototypeStore } from './store'

/**
 * About's two jobs are the version and diagnostics (`scope.md`, Settings);
 * Setup re-entry is the action scope puts on the same section. The log path is
 * text, not a link: the prototype has no Finder and no file system.
 */
const store = useSettingsPrototypeStore()

// The app reads this from package.json in main; a docs page has no main process.
const APP_VERSION = '0.0.0'
</script>
