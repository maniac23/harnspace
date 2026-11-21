import type { Problem, ProblemCode } from '../../../shared/scan'

/**
 * The renderer's own copy for a problem code. `adapters.md` keeps `Problem.message`
 * as the raw detail for logs and says the renderer shows the code's copy, so a
 * filesystem path or parser sentence never reaches a screen. The set is closed,
 * which is what makes this map exhaustive rather than a fallback chain.
 */
const PROBLEM_COPY: Readonly<Record<ProblemCode, string>> = {
  'source-absent': 'This folder does not exist.',
  'source-unreadable': 'This folder could not be read.',
  'parse-error': 'The frontmatter could not be parsed.',
  'missing-manifest': 'There is no SKILL.md in this folder.',
  'missing-required-field': 'A required frontmatter field is missing.',
  'name-mismatch': 'The frontmatter name does not follow this agent’s rule for the folder name.',
  'entry-invalid': 'This entry is not valid for this agent.',
  'encoding-invalid': 'The file is not valid UTF-8.',
  'escaping-symlink': 'A symlink resolves outside the skills folder.',
  'too-large': 'This skill is larger than the app will read.',
  'truncated-listing': 'Some entries in this folder were not read.',
  unclassified: 'This resource could not be read.',
}

export const problemCopy = (problem: Problem): string => PROBLEM_COPY[problem.code]
