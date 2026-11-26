<template>
  <section class="flex flex-col gap-4" aria-label="What Agent Hub reads" data-testid="setup-step-disclosure">
    <Notice tone="neutral" data-testid="setup-disclosure-before">
      Nothing below has been read yet. The scan runs only after you reach the last step.
    </Notice>

    <p class="text-small text-ink-muted">
      Availability is the only thing checked before this step: Agent Hub has looked for each agent’s own folder and
      opened no file. Every source is listed, including the folders one agent shares with another.
    </p>

    <div class="flex flex-col gap-4">
      <Card v-for="agent in AGENTS" :key="agent.id">
        <div class="flex flex-col gap-4" :data-agent-id="agent.id" :data-availability="store.availabilityOf(agent.id)">
          <header class="flex items-start gap-3">
            <IconTile size="md" tone="raised">
              <AgentGlyph :agent="agent.id" :size="16" />
            </IconTile>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 class="text-title-3 text-ink">{{ agent.name }}</h2>
                <Pill
                  :variant="store.availabilityOf(agent.id) === 'available' ? 'ok' : 'neutral'"
                  :dot="store.availabilityOf(agent.id) === 'available'"
                  size="md"
                  data-testid="setup-disclosure-availability"
                  :data-availability="store.availabilityOf(agent.id)"
                >
                  {{ AGENT_AVAILABILITY_LABELS[store.availabilityOf(agent.id)] }}
                </Pill>
              </div>
              <p class="mt-1 break-all font-mono text-caption text-ink-subtle">{{ agent.roots.join(' · ') }}</p>
            </div>
          </header>

          <div class="flex flex-col gap-3">
            <section
              v-for="kind in agent.kinds"
              :key="kind.kind"
              class="border-t border-border pt-3 first:border-t-0 first:pt-0"
              :data-kind="kind.kind"
            >
              <h3 class="text-caption uppercase tracking-overline text-ink-subtle">
                {{ RESOURCE_KIND_PLURALS[kind.kind] }}
              </h3>
              <ul class="mt-1.5">
                <li
                  v-for="source in kind.sources"
                  :key="source.id"
                  class="flex min-h-7 items-center gap-3"
                  data-testid="setup-disclosure-source"
                >
                  <code class="min-w-0 flex-1 break-all font-mono text-mono text-ink-muted" :title="source.path">
                    {{ source.path }}
                  </code>
                  <span class="text-caption text-ink-subtle">{{ roleLabel(source.role) }}</span>
                  <Button variant="ghost" size="sm" :title="REVEAL_TITLE">Reveal</Button>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </Card>
    </div>

    <p class="text-small text-ink-muted" data-testid="setup-log-disclosure">
      Agent Hub keeps one local log at
      <code class="font-mono text-mono text-ink-subtle">~/Library/Logs/Agent Hub</code>, and nothing leaves this Mac:
      no telemetry, no update check, no remote asset. An unreadable folder is reported with Reveal in Finder rather
      than asked about with a system permission dialog.
    </p>
  </section>
</template>

<script setup lang="ts">
import type { SourceRole } from '../../../../src/shared/scan'
import Button from '@/components/ui/Button/Button.vue'
import Card from '@/components/ui/Card/Card.vue'
import IconTile from '@/components/ui/IconTile/IconTile.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import Pill from '@/components/ui/Pill/Pill.vue'
import { AGENT_AVAILABILITY_LABELS } from '@/derive/agents'
import { RESOURCE_KIND_PLURALS } from '@/derive/resource-kinds'

import AgentGlyph from '../shared/AgentGlyph.vue'
import { REVEAL_TITLE } from '../shared/no-ops'
import { AGENTS } from './fixtures'
import { useSetupPrototypeStore } from './store'

/**
 * Disclosure first (`F-05`): every folder the scan will read, named before the
 * scan has opened one. The unavailable agent keeps its paths too — the screen's
 * job is to say what would be read, not to hide the folder that is missing.
 */
const store = useSetupPrototypeStore()

const roleLabel = (role: SourceRole): string =>
  role === 'native' ? 'Own folder' : 'Compatibility folder'
</script>
