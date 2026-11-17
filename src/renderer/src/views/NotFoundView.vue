<template>
  <main
    class="min-h-screen bg-canvas px-(--ah-space-9) py-(--ah-space-9)"
    data-testid="not-found"
  >
    <h1 class="text-title-2 text-text">
      This screen does not exist
    </h1>
    <p class="mt-(--ah-space-5) max-w-(--ah-size-list-width) text-body text-text-muted">
      The link that brought you here is out of date. Nothing was changed and nothing was deleted.
    </p>
    <Button
      as-child
      class="mt-(--ah-space-7)"
    >
      <RouterLink to="/dashboard">Back to Dashboard</RouterLink>
    </Button>
  </main>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
</script>
