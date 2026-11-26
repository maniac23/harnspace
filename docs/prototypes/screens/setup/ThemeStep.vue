<template>
  <section class="flex flex-col gap-4" aria-label="Theme" data-testid="setup-step-theme">
    <p class="text-body text-ink-muted">
      System follows the appearance macOS reports and changes with it; Light and Dark stay fixed.
    </p>

    <fieldset class="flex flex-col gap-3">
      <legend class="sr-only">Appearance</legend>
      <label
        v-for="option in THEME_OPTIONS"
        :key="option.value"
        class="flex items-start gap-4 rounded-card border border-border bg-surface p-5"
        data-testid="setup-theme-option"
        :data-theme-value="option.value"
      >
        <input
          type="radio"
          name="setup-theme"
          class="mt-0.5 size-4 accent-accent"
          :value="option.value"
          :checked="store.theme === option.value"
          data-testid="setup-theme-choice"
          @change="store.chooseTheme(option.value)"
        />
        <span class="flex flex-col gap-1">
          <span class="text-base-medium text-ink">{{ option.label }}</span>
          <span class="text-small text-ink-subtle">{{ option.description }}</span>
        </span>
      </label>
    </fieldset>

    <p class="text-caption text-ink-subtle">
      Setup records this preference with the completion flag. It writes no agent file and deletes nothing.
    </p>
  </section>
</template>

<script setup lang="ts">
import { THEME_OPTIONS } from '@/derive/theme'

import { useSetupPrototypeStore } from './store'

/**
 * Three radios, the same copy Settings uses. Choosing one is a preference the
 * prototype remembers across steps; the review's theme toggle stays separate so
 * both palettes remain one click apart whatever the step says.
 */
const store = useSetupPrototypeStore()
</script>
