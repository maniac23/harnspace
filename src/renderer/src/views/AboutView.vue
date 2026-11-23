<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="about">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 class="text-title-3 text-text">About</h1>
      <span class="flex-1" />
      <SettingsNav />
    </header>

    <div class="mx-auto flex w-full max-w-3xl flex-col gap-(--ah-space-8) px-(--ah-space-9) py-(--ah-space-9)">
      <section class="flex flex-col gap-(--ah-space-3)">
        <h2 class="text-title-2 text-text">Agent Hub</h2>
        <p class="font-mono text-mono text-text-subtle" data-testid="about-version">
          Version {{ store.appVersion ?? 'unknown' }}
        </p>
        <p class="text-body text-text-muted">
          Setup is the first-run disclosure: the folders Agent Hub reads, which agents are scanned, the theme, and one
          scan. Running it again re-reads the disclosure and changes nothing on disk; completion is already recorded and
          stays recorded.
        </p>
        <div>
          <Button as-child variant="secondary" data-testid="about-run-setup">
            <RouterLink to="/setup/1?restart=1">Run setup again</RouterLink>
          </Button>
        </div>
      </section>

      <section
        class="flex flex-col gap-(--ah-space-3) border-t border-border pt-(--ah-space-7)"
        aria-labelledby="about-diagnostics-heading"
      >
        <h2 id="about-diagnostics-heading" class="text-title-2 text-text">Diagnostics</h2>
        <p class="text-body text-text-muted">
          Copy diagnostics puts the app's versions, this session's state and scan summary, failed writes and the last
          500 lines of the local log on the clipboard. The log lives at
          <code class="font-mono text-mono text-text-subtle">~/Library/Logs/Agent Hub/main.log</code>, is bounded and
          rotated, and nothing leaves this Mac. There is no diagnostics screen and no setting to change any of this.
        </p>
        <div class="flex items-center gap-(--ah-space-4)">
          <Button variant="secondary" data-testid="about-copy-diagnostics" @click="copy"> Copy diagnostics </Button>
          <span v-if="copied === 'diagnostics'" class="text-small text-text-muted" data-testid="about-copy-feedback">
            Copied to the clipboard.
          </span>
          <span
            v-else-if="copyError !== undefined"
            class="text-small text-status-broken"
            data-testid="about-copy-error"
          >
            {{ copyError }}
          </span>
        </div>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink } from 'vue-router'

import { copyDiagnostics } from '../bridge/client'
import SettingsNav from '../components/SettingsNav/SettingsNav.vue'
import Button from '../components/ui/Button/Button.vue'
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
