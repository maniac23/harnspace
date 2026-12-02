<template>
  <main class="flex min-h-0 flex-1 flex-col bg-canvas" data-testid="about">
    <div class="flex w-full flex-col gap-6 px-8 pt-8 pb-12">
      <SettingsNav />
      <PageHeader title="About" :show-restore="false">
        <template #description>Version, diagnostics and the first-run disclosure.</template>
      </PageHeader>

      <Card body="list">
        <div class="divide-y divide-border">
          <FormRow label="Version">
            <template #hint>
              <span class="block">Harnspace</span>
              <span class="block" data-testid="about-licence">MIT licence · © 2026 Mikhail Tukai</span>
            </template>
            <span class="font-mono text-mono text-ink-muted" data-testid="about-version">
              {{ store.appVersion ?? 'unknown' }}
            </span>
          </FormRow>

          <FormRow label="Diagnostics">
            <template #hint>
              Copy diagnostics puts the app's versions, this session's state and scan summary, failed writes and the
              last 500 lines of the local log on the clipboard. The log lives at
              <code class="font-mono text-mono text-ink-subtle">~/Library/Logs/Harnspace/main.log</code>, is bounded and
              rotated, and nothing leaves this Mac. There is no diagnostics screen and no setting to change any of this.
            </template>

            <div class="flex flex-col items-end gap-1.5">
              <Button variant="secondary" size="lg" data-testid="about-copy-diagnostics" @click="copy">
                Copy diagnostics
              </Button>
              <p
                v-if="copied === 'diagnostics'"
                class="text-small text-ink-muted"
                role="status"
                data-testid="about-copy-feedback"
              >
                Copied to the clipboard.
              </p>
              <p
                v-else-if="copyError !== undefined"
                class="text-small text-status-broken"
                role="alert"
                data-testid="about-copy-error"
              >
                {{ copyError }}
              </p>
            </div>
          </FormRow>

          <FormRow
            label="Setup"
            hint="The first-run disclosure: the folders Harnspace reads, which agents are scanned, the theme, and one scan. Running it again changes nothing on disk."
          >
            <Button as-child variant="secondary" size="lg" data-testid="about-run-setup">
              <RouterLink to="/setup/1?restart=1">Run setup again</RouterLink>
            </Button>
          </FormRow>
        </div>
      </Card>
    </div>
  </main>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink } from 'vue-router'

import { copyDiagnostics } from '../bridge/client'
import SettingsNav from '../components/SettingsNav/SettingsNav.vue'
import Button from '../components/ui/Button/Button.vue'
import Card from '../components/ui/Card/Card.vue'
import FormRow from '../components/ui/FormRow/FormRow.vue'
import PageHeader from '../components/ui/PageHeader/PageHeader.vue'
import { useCopyFeedback } from '../composables/useCopyFeedback'
import { useAppStateStore } from '../stores/app-state'

/**
 * About's two jobs are the version with Run setup again (`scope.md`, Settings)
 * and Copy diagnostics (`diagnostics.md`, Copy diagnostics). The snapshot is
 * composed in main and lands on the clipboard; this screen never holds it.
 */
const store = useAppStateStore()
const { copied, show, clear } = useCopyFeedback()
const copyError = ref<string | undefined>()

const copy = async (): Promise<void> => {
  copyError.value = undefined
  const reply = await copyDiagnostics()
  if (reply.ok) {
    show('diagnostics')
    return
  }

  // A failed clipboard write is `internal`; the copy belongs to the code, not
  // to a message the bridge does not carry. Clear any earlier success so the
  // screen cannot show "copied" beside a failure.
  clear()
  copyError.value = 'Diagnostics could not be copied. Try again.'
}
</script>
