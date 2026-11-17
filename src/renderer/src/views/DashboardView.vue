<script setup lang="ts">
// Probe screen for the packaging slice: the Dashboard composition is #26's, and
// this exists so a route has something to render before any state exists.
</script>

<template>
  <main
    class="min-h-screen bg-canvas px-(--ah-space-9) py-(--ah-space-9)"
    data-testid="dashboard"
  >
    <h1 class="text-title-2 text-text">
      Dashboard
    </h1>
    <p class="mt-(--ah-space-5) text-body text-text-muted">
      Served from <code class="font-mono text-mono text-text">app://agent-hub</code> inside the packaged app.
    </p>
    <p class="mt-(--ah-space-3) text-base text-text-subtle">
      Counts arrive with the first scan.
    </p>
  </main>
</template>
