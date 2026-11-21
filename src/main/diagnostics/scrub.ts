/**
 * The process-lifetime set `diagnostics.md` describes: every literal the MCP
 * normaliser is about to mask, so an interpolated error message or a stack line
 * cannot carry it into a log. Memory only, never persisted; a value shorter than
 * eight characters is not registered because scrubbing it would corrupt the log
 * while confirming nothing the four-character digest does not already show.
 */
const MIN_SCRUB_LENGTH = 8
const REDACTED = '[redacted]'

const maskedLiterals = new Set<string>()

export const registerMaskedLiteral = (value: string): void => {
  if (value.length >= MIN_SCRUB_LENGTH) maskedLiterals.add(value)
}

export const scrubText = (value: string): string => {
  let scrubbed = value
  // Longest first: a shorter registered value would otherwise leave the tail of
  // a longer one behind (`secret12` turning `secret1234` into `[redacted]34`).
  for (const literal of [...maskedLiterals].sort((left, right) => right.length - left.length)) {
    if (scrubbed.includes(literal)) scrubbed = scrubbed.replaceAll(literal, REDACTED)
  }
  return scrubbed
}

/** Test isolation only; the app never clears a set that is meant to outlive a read. */
export const resetScrubSet = (): void => {
  maskedLiterals.clear()
}
