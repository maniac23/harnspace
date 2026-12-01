import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { channelContracts } from '../../../shared/ipc/channels'
import type { Result } from '../../../shared/ipc/envelope'
import { ScanProgressSchema, type ScanProgress } from '../../../shared/ipc/events'
import type { IpcChannel } from '../../../shared/ipc/names'
import type { AppState, Theme } from '../../../shared/ipc/state'
import type { RecoveryAction } from '../../../shared/journal'
import { RESOURCE_KINDS, type ResourceKind } from '../../../shared/scan'
import { WriteProgressSchema, type WriteProgress } from '../../../shared/write'
import {
  cancelScan as requestCancelScan,
  deleteBackup as requestDeleteBackup,
  readAppState,
  startScan as requestStartScan,
  subscribeToScanProgress,
  subscribeToState,
  subscribeToWriteProgress,
} from '../bridge/client'
import { deriveAttentionSurface, type AttentionSurface } from '../derive/attention'
import { deriveAgentsSurface, type AgentsSurface } from '../derive/agents'
import { deriveBackupsSurface, type BackupsSurface } from '../derive/backups'
import { deriveMcpSurface, type McpSurface } from '../derive/mcp'
import { derivePluginsSurface, type PluginsSurface } from '../derive/plugins'
import { deriveRecoveryNotices, type RecoveryNotice } from '../derive/recovery'
import { deriveSkillsSurface, type SkillsSurface } from '../derive/skills'
import { issuesOf, reportContractViolation } from '../diagnostics/report'

const ZERO_COUNTS: Record<ResourceKind, number> = { skill: 0, plugin: 0, mcp: 0 }

/**
 * The one read model. Every push is parsed through the registry's own success
 * schema before it is applied; the boot value arrives already parsed by the
 * bridge client. The store only moves forward, so a late arrival cannot undo a
 * newer state. Everything else — counts, availability, attention — is derived
 * here, never in main.
 *
 * Scan progress is not state: it is advisory, lossy and terminal-free. It is
 * kept only to drive a progress display, an event for an older generation is
 * dropped, and every applied state push clears it — that is what ends it, not a
 * final event (`docs/architecture/ipc.md`).
 */
export const useAppStateStore = defineStore('appState', () => {
  const state = ref<AppState | null>(null)
  const scanProgress = ref<ScanProgress | null>(null)
  const writeProgress = ref<WriteProgress | null>(null)
  /**
   * Session-only dismissal: it lives in this store, never in the pushed state,
   * so a refresh cannot resurrect a notice the person closed and a relaunch
   * starts with none (`docs/product/dashboard-ux.md`).
   */
  const dismissedRecoveryActions = ref<RecoveryAction[]>([])
  let isStarted = false

  /** Applies a state that has already crossed the wire schema: revision rule and assignment only. */
  const applyState = (next: AppState): boolean => {
    if (state.value !== null && next.revision <= state.value.revision) return false

    state.value = next
    scanProgress.value = null
    return true
  }

  /** The validating door for an unknown payload: refuse and report before applying. */
  const ingest = (raw: unknown, channel: IpcChannel = 'app:state-changed'): boolean => {
    // `app:state-changed` has no registry row, so its payload is parsed with
    // `app:state`'s success schema. That gap is recorded, not closed, here: a
    // push contract would belong beside `app:state`'s in the channel table.
    const parsed = channelContracts['app:state'].success.safeParse(raw)
    if (!parsed.success) {
      reportContractViolation(channel, issuesOf(parsed.error))
      return false
    }

    return applyState(parsed.data)
  }

  /**
   * The same door for progress: it is parsed before it can reach a view, and a
   * generation at or below the stored scan's cannot be a newer pass, so it is
   * ignored rather than shown as if it were current.
   */
  const ingestProgress = (raw: unknown): boolean => {
    const parsed = ScanProgressSchema.safeParse(raw)
    if (!parsed.success) {
      reportContractViolation('scan:progress', issuesOf(parsed.error))
      return false
    }

    const storedGeneration = state.value?.scan?.generation
    if (storedGeneration !== undefined && parsed.data.generation <= storedGeneration) return false
    if (scanProgress.value !== null && parsed.data.generation < scanProgress.value.generation) return false

    scanProgress.value = parsed.data
    return true
  }

  /**
   * The same door for a write's advisory progress. A plan is executed one at a
   * time, so the latest event is the whole display; the sheet filters on its
   * own plan id and closes on the state push, which is why this value is not
   * cleared there — clearing it mid-flight would reset the steps just before
   * the sheet disappears.
   */
  const ingestWriteProgress = (raw: unknown): boolean => {
    const parsed = WriteProgressSchema.safeParse(raw)
    if (!parsed.success) {
      reportContractViolation('writes:progress', issuesOf(parsed.error))
      return false
    }

    writeProgress.value = parsed.data
    return true
  }

  /** The boot read, then the push streams. Subscribed before the read so no push is missed. */
  const start = async (): Promise<void> => {
    if (isStarted) return
    isStarted = true

    subscribeToState((pushed) => ingest(pushed))
    subscribeToScanProgress((progress) => ingestProgress(progress))
    subscribeToWriteProgress((progress) => ingestWriteProgress(progress))

    const boot = await readAppState()
    if (boot.ok) applyState(boot.data)
  }

  /** The resolved cancel is what clears the display, because no further event arrives. */
  const cancelScan = async (): Promise<Result<null>> => {
    const reply = await requestCancelScan()
    if (reply.ok) scanProgress.value = null
    return reply
  }

  const hasNoSelectedAgents = computed(() => (state.value?.settings.agentSelection ?? []).length === 0)

  /**
   * Both read surfaces share one rule: a selection emptied after the last scan
   * is already known to the renderer, and waiting for the next pass would show
   * rows for agents that are no longer read. Everything else is the derives'.
   */
  const withEmptySelection = <Surface extends { readonly kind: string }>(
    surface: Surface,
  ): Surface | { readonly kind: 'no-agents' } => {
    if (surface.kind !== 'no-scan' && state.value !== null && hasNoSelectedAgents.value) {
      return { kind: 'no-agents' }
    }
    return surface
  }

  const counts = computed<Record<ResourceKind, number>>(() => {
    const totals = { ...ZERO_COUNTS }
    for (const agent of state.value?.scan?.agents ?? []) {
      for (const kind of RESOURCE_KINDS) totals[kind] += agent.counts[kind]
    }
    return totals
  })

  const appVersion = computed(() => state.value?.appVersion ?? null)
  const theme = computed<Theme>(() => state.value?.settings.theme ?? 'system')
  const isScanning = computed(() => scanProgress.value !== null)

  /** The Skills list, derived once from the pushed state (no per-row channel). */
  const skills = computed<SkillsSurface>(() =>
    withEmptySelection(deriveSkillsSurface(state.value?.scan ?? null, state.value?.adapters ?? [])),
  )

  /** Broken and Drifted live Installations, plus any failed rollback, for the Dashboard. */
  const attention = computed<AttentionSurface>(() =>
    deriveAttentionSurface(state.value?.scan ?? null, state.value?.adapters ?? [], state.value?.recoveries ?? []),
  )

  /** One Dashboard notice per distinct recovery action, minus this launch's dismissals. */
  const recoveryNotices = computed<readonly RecoveryNotice[]>(() =>
    deriveRecoveryNotices(state.value?.recoveries ?? [], dismissedRecoveryActions.value),
  )

  const dismissRecovery = (action: RecoveryAction): void => {
    if (!dismissedRecoveryActions.value.includes(action)) dismissedRecoveryActions.value.push(action)
  }

  /** The read-only plugin inventory, one row per Installation, from the same one scan. */
  const plugins = computed<PluginsSurface>(() =>
    withEmptySelection(derivePluginsSurface(state.value?.scan ?? null, state.value?.adapters ?? [])),
  )

  /** The cross-agent MCP table, keyed by normalised name, from the same one scan. */
  const mcp = computed<McpSurface>(() =>
    withEmptySelection(deriveMcpSurface(state.value?.scan ?? null, state.value?.adapters ?? [])),
  )

  /**
   * Both Dashboard and Agents read this one surface. `adapters` is the registry,
   * so the list is complete before any scan and unavailable agents can still
   * show the paths they would read.
   */
  const agents = computed<AgentsSurface>(() =>
    deriveAgentsSurface(
      state.value?.scan ?? null,
      state.value?.adapters ?? [],
      state.value?.settings.agentSelection ?? [],
      state.value?.availability ?? [],
    ),
  )

  /** The same availability the Agents screen shows, asked as one number. */
  const availableAgentCount = computed(() => agents.value.summary.available)

  /** The Backups screen's rows, from the manifests in the one pushed state. */
  const backups = computed<BackupsSurface>(() =>
    deriveBackupsSurface(state.value?.backups ?? [], state.value?.adapters ?? []),
  )

  /** Retention's running count for this launch, shown after the write sheet closes. */
  const backupsPruned = computed(() => state.value?.backupsPruned ?? 0)

  /** Permanent deletion; the state push that follows is what removes the row. */
  const deleteBackup = (backupId: string): Promise<Result<null>> => requestDeleteBackup(backupId)

  return {
    state,
    scanProgress,
    writeProgress,
    isScanning,
    ingest,
    ingestProgress,
    ingestWriteProgress,
    start,
    startScan: requestStartScan,
    cancelScan,
    deleteBackup,
    counts,
    availableAgentCount,
    appVersion,
    theme,
    hasNoSelectedAgents,
    skills,
    plugins,
    mcp,
    attention,
    recoveryNotices,
    dismissRecovery,
    agents,
    backups,
    backupsPruned,
  }
})
