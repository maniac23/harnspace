import type { AppState } from '../../../shared/ipc/state'
import { normaliseResourceName } from '../../../shared/scan'
import type { InstallationStatusOrAbsent, WritePlan } from '../../../shared/write'

/**
 * What the scan that follows a committed write says about that write. A failed
 * pass leaves the sheet open; a successful pass closes it only when it actually
 * confirms the plan's outcome. The second case matters because a restore's
 * `before` backup can rewrite a managed record while the live tree is restored
 * from drifted files: the write's own journal commits, then the scan honestly
 * reports Broken (`skills-ux.md`).
 */
export type CommittedScanState =
  | { readonly kind: 'pending' }
  | { readonly kind: 'failed'; readonly generation: number }
  | {
      readonly kind: 'disagrees'
      readonly generation: number
      readonly observed: InstallationStatusOrAbsent
    }
  | { readonly kind: 'confirmed'; readonly generation: number }

const expectedStatus = (plan: WritePlan): InstallationStatusOrAbsent => {
  if (plan.kind === 'remove') return 'absent'
  if (plan.kind === 'install') return 'managed'
  if (plan.restore?.outcome === 'removed') return 'absent'
  return plan.restore?.outcome ?? 'managed'
}

/**
 * The non-shadowed Installation the plan wrote, matched by the row identity the
 * scan and the plan share. A missing row is `absent`: that is a confirmation for
 * a remove, and a disagreement for anything expected to be present.
 */
const observedStatus = (plan: WritePlan, state: Pick<AppState, 'scan'> | null): InstallationStatusOrAbsent => {
  const resourceName = normaliseResourceName(plan.resourceName)
  const installation = state?.scan?.installations.find(
    (candidate) =>
      candidate.agentId === plan.agentId &&
      candidate.sourceId === plan.sourceId &&
      candidate.shadowedBy === undefined &&
      normaliseResourceName(candidate.name) === resourceName,
  )
  return installation?.status ?? 'absent'
}

/** The predicate the write flow and the committed sheet share. */
export const committedScanState = (
  plan: WritePlan,
  scanGeneration: number,
  state: Pick<AppState, 'lastScanOutcome' | 'scan'> | null,
): CommittedScanState => {
  const outcome = state?.lastScanOutcome ?? null
  if (outcome === null || outcome.generation <= scanGeneration) return { kind: 'pending' }
  if (outcome.kind === 'failed') return { kind: 'failed', generation: outcome.generation }

  const observed = observedStatus(plan, state)
  return observed === expectedStatus(plan)
    ? { kind: 'confirmed', generation: outcome.generation }
    : { kind: 'disagrees', generation: outcome.generation, observed }
}
