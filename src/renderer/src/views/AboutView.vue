<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="about">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 class="text-title-3 text-text">About</h1>
      <span class="flex-1" />
      <RouterLink
        to="/dashboard"
        class="text-base-medium text-accent-strong hover:underline"
        data-testid="about-dashboard-link"
      >
        Dashboard
      </RouterLink>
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
      </section>

      <Button as-child variant="secondary" data-testid="about-run-setup">
        <RouterLink to="/setup/1?restart=1">Run setup again</RouterLink>
      </Button>
    </div>
  </main>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

import Button from '../components/ui/Button/Button.vue'
import { useAppStateStore } from '../stores/app-state'

/** About's one job in this build is version and Run setup again (`scope.md`, Settings). */
const store = useAppStateStore()
</script>
