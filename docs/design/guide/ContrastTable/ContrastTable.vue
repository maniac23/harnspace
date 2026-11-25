<template>
  <div class="space-y-5">
    <div class="overflow-hidden rounded-card border border-border bg-surface">
      <table class="w-full text-left">
        <thead class="border-b border-border">
          <tr class="text-small text-ink-subtle">
            <th class="px-4 py-2 font-medium">Pair</th>
            <th class="w-20 px-4 py-2 text-right font-medium">Ratio</th>
            <th class="w-16 px-4 py-2 text-right font-medium">AA</th>
            <th class="w-16 px-4 py-2 text-right font-medium">AAA</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="pair in results"
            :key="`${pair.label}-${pair.fg}-${pair.bg}`"
            class="border-b border-border last:border-b-0"
          >
            <td class="px-4 py-2">
              <span class="text-base text-ink">{{ pair.label }}</span>
              <span v-if="pair.note" class="ml-2 text-small text-ink-subtle">{{ pair.note }}</span>
              <span class="ml-2 text-caption uppercase tracking-overline text-ink-subtle">
                {{ pair.kind === 'text' ? '1.4.3' : pair.kind === 'non-text' ? '1.4.11' : 'decorative' }}
              </span>
            </td>
            <td class="ds-tabular px-4 py-2 text-right text-base text-ink">{{ pair.ratio.toFixed(2) }}</td>
            <td class="px-4 py-2 text-right">
              <span
                class="inline-flex items-center gap-1.5 text-base"
                :class="pair.aa === null ? 'text-ink-subtle' : pair.aa ? 'text-ink-muted' : 'text-status-broken'"
              >
                <span
                  v-if="pair.aa !== null"
                  class="size-1.5 rounded-full"
                  :class="pair.aa ? 'bg-status-ok-dot' : 'bg-status-broken'"
                />
                {{ verdict(pair.aa) }}
              </span>
            </td>
            <td class="px-4 py-2 text-right">
              <span
                class="inline-flex items-center gap-1.5 text-base"
                :class="pair.aaa === null ? 'text-ink-subtle' : pair.aaa ? 'text-ink-muted' : 'text-status-broken'"
              >
                <span
                  v-if="pair.aaa !== null"
                  class="size-1.5 rounded-full"
                  :class="pair.aaa ? 'bg-status-ok-dot' : 'bg-status-broken'"
                />
                {{ verdict(pair.aaa) }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="rounded-card border border-border bg-surface p-4" data-contrast-ignore>
      <p class="text-base text-ink">AA (1.4.3 / 1.4.11): {{ aaPass }}/{{ applicable.length }} pairs</p>
      <p class="mt-1 text-base text-ink">
        AAA (1.4.6): {{ aaaPass }}/{{ aaaPairs.length }} text pairs · {{ audit.measured }} text nodes measured ·
        {{ audit.failures.length }} below the text floor
      </p>
      <p class="mt-1 text-small text-ink-subtle">
        {{ audit.exempt }} inactive node(s) exempt · {{ audit.unmeasured }} unmeasured (image or gradient backdrop) ·
        {{ theme }} theme
      </p>
      <ul v-if="audit.failures.length" class="mt-2 space-y-1">
        <li v-for="failure in audit.failures" :key="failure.label" class="text-small text-status-broken">
          {{ failure.label }} — {{ failure.ratio.toFixed(2) }}:1, floor {{ failure.floor }}:1
        </li>
      </ul>
    </div>

    <dl class="grid grid-cols-3 gap-3">
      <div class="rounded-card border border-border bg-surface p-3">
        <dt class="text-base font-medium text-ink">1.4.3 Contrast (Minimum)</dt>
        <dd class="mt-1 text-small text-ink-muted">
          AA. Text and large text have separate floors; inactive controls and logo text are exempt.
        </dd>
      </div>
      <div class="rounded-card border border-border bg-surface p-3">
        <dt class="text-base font-medium text-ink">1.4.6 Contrast (Enhanced)</dt>
        <dd class="mt-1 text-small text-ink-muted">
          AAA. The system targets it for every text pair, without the large-text allowance: the sage is deep enough for
          its label, and the secondary text ladder stays above the floor.
        </dd>
      </div>
      <div class="rounded-card border border-border bg-surface p-3">
        <dt class="text-base font-medium text-ink">1.4.11 Non-text Contrast</dt>
        <dd class="mt-1 text-small text-ink-muted">
          AA. Control boundaries, focus rings and meaningful graphics. Separators are decorative and outside the
          criterion.
        </dd>
      </div>
    </dl>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import type { PairResult } from '../../../../src/tokens/contrast'
import { auditText, measureFromStylesheet, type AuditResult } from '../contrast'
import { useGuideThemeStore } from '../useGuideTheme'

const { theme } = storeToRefs(useGuideThemeStore())

const results = ref<PairResult[]>([])
const audit = ref<AuditResult>({ measured: 0, exempt: 0, unmeasured: 0, failures: [] })

const measure = (): void => {
  results.value = measureFromStylesheet()
  const scope = document.querySelector<HTMLElement>('[data-audit]')
  audit.value = scope ? auditText(scope) : { measured: 0, exempt: 0, unmeasured: 0, failures: [] }
}

/** Measure with transitions disabled; the class is opened by the theme change. */
const refresh = (): void => {
  const root = document.documentElement
  root.classList.add('guide-measuring')
  void nextTick(() => {
    measure()
    root.classList.remove('guide-measuring')
  })
}

onMounted(refresh)
watch(theme, refresh)

const applicable = computed(() => results.value.filter((pair) => pair.aa !== null))
const aaPass = computed(() => applicable.value.filter((pair) => pair.aa).length)
const aaaPairs = computed(() => results.value.filter((pair) => pair.aaa !== null))
const aaaPass = computed(() => aaaPairs.value.filter((pair) => pair.aaa).length)

const verdict = (isPassing: boolean | null): string => (isPassing === null ? 'n/a' : isPassing ? 'Pass' : 'Fail')
</script>
