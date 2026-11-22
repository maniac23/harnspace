import type { WritePlan } from '../../shared/write'
import { createWriteId } from './ids'

/**
 * The single-use plan ids behind `writes:previewInstall` and
 * `writes:execute` (`docs/architecture/ipc.md`, The write handshake). Main
 * keeps the plan and hands the renderer an id, so the thing executed is the
 * thing previewed and a returned payload is never trusted.
 *
 * A plan is invalidated by any import, by any write starting, by being
 * executed once, and ten minutes after it was made. Expiry is checked when an
 * id is claimed rather than by a timer: a stored plan costs one object and a
 * stale id answers `plan-stale` exactly when someone tries to use it.
 */

/** Ten minutes, stated once (`ipc.md`). */
export const PLAN_TTL_MS = 10 * 60 * 1000

export interface StoredPlan {
  readonly planId: string
  readonly plan: WritePlan
}

export interface PlanStore {
  /** Store a plan and manufacture the id the renderer will hold. */
  keep(plan: WritePlan): StoredPlan
  /** Claim a plan; null means unknown, used, expired or invalidated. */
  take(planId: string): WritePlan | null
  /** Any import or any write starting invalidates every outstanding preview. */
  invalidateAll(): void
}

export interface PlanStoreOptions {
  readonly now?: () => number
  readonly ttlMs?: number
}

export const createPlanStore = (options: PlanStoreOptions = {}): PlanStore => {
  const now = options.now ?? (() => Date.now())
  const ttl = options.ttlMs ?? PLAN_TTL_MS
  const plans = new Map<string, { readonly plan: WritePlan; readonly createdAt: number }>()

  const dropExpired = (): void => {
    const current = now()
    for (const [id, entry] of plans) {
      if (current - entry.createdAt >= ttl) plans.delete(id)
    }
  }

  return {
    keep: (plan) => {
      dropExpired()
      const planId = createWriteId('plan', now())
      plans.set(planId, { plan, createdAt: now() })
      return { planId, plan }
    },
    take: (planId) => {
      dropExpired()
      const entry = plans.get(planId)
      if (entry === undefined) return null
      plans.delete(planId)
      return entry.plan
    },
    invalidateAll: () => plans.clear(),
  }
}
