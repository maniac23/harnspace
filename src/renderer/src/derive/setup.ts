import type { ResourceKind } from '../../../shared/scan'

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

/**
 * Why each step exists, stated once under the page header. Disclosure is
 * truthful: no source has been read before this window exists, so the first
 * step lists the folders using live availability alone, and the fourth step is
 * the first pass that reads them.
 */
export const STEP_REASONS: Readonly<Record<SetupStep, string>> = {
  1: 'Nothing has been read yet. This step lists every folder Agent Hub will read, and the one log it keeps; checking whether an agent’s folder exists reads no file.',
  2: 'Choose which agents are read. A deselected agent is never read and contributes nothing to any count.',
  3: 'Choose how Agent Hub looks. The choice is recorded with the completion flag and remembered.',
  4: 'Read the selected folders so the Dashboard has counts. This is the first pass that reads files, and it writes nothing.',
}

/** A count is null while no scan has finished, or when its source was unreadable. */
export type SetupCounts = Readonly<Record<ResourceKind, number | null>>

/** A route param is `string | string[]`; anything but 1–4 is not a step. */
export const parseSetupStep = (raw: unknown): SetupStep | null => {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') return null

  const step = Number(value)
  return SETUP_STEPS.find((candidate) => candidate === step) ?? null
}
