/**
 * Setup's four steps are the route, not view state (`renderer-host.md`):
 * `/setup/:step` is addressable, re-runnable from About, and main chooses the
 * first one from the stored flag before the window exists.
 */

export const FIRST_SETUP_STEP = 1

export const LAST_SETUP_STEP = 4

export const SETUP_STEPS = [FIRST_SETUP_STEP, 2, 3, LAST_SETUP_STEP] as const

export type SetupStep = (typeof SETUP_STEPS)[number]

export const SETUP_STEP_COUNT = SETUP_STEPS.length

export const SETUP_STEP_TITLES: Readonly<Record<SetupStep, string>> = {
  1: 'What Agent Hub reads',
  2: 'Agents to scan',
  3: 'Theme',
  4: 'Initial scan',
}

/** A route param is `string | string[]`; anything but 1–4 is not a step. */
export const parseSetupStep = (raw: unknown): SetupStep | null => {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') return null

  const step = Number(value)
  return SETUP_STEPS.find((candidate) => candidate === step) ?? null
}
