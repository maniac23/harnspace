<template>
  <main class="min-h-screen bg-canvas px-8 py-8" data-testid="not-found">
    <h1 class="text-title-2 text-ink">This screen does not exist</h1>
    <p class="mt-3 max-w-list text-body text-ink-muted">
      The link that brought you here is out of date. Nothing was changed and nothing was deleted.
    </p>
    <Button as-child class="mt-5">
      <RouterLink to="/dashboard">Back to Dashboard</RouterLink>
    </Button>
  </main>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
</script>
