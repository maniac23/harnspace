import type { Problem, ProblemCode, ResourceKind } from '../../../shared/scan'

/**
 * The renderer's own copy for a problem code. `adapters.md` keeps `Problem.message`
 * as the raw detail for logs and says the renderer shows the code's copy, so a
 * filesystem path or parser sentence never reaches a screen. The set is closed,
 * which is what makes this map exhaustive rather than a fallback chain.
 *
 * The copy is kind-aware because one code can mean different files: a
 * `parse-error` is frontmatter in a skill and a manifest in a plugin, and a
 * `missing-manifest` names `SKILL.md` for one and `plugin.json` for the other.
 * Anything a kind does not override falls back to the neutral sentence.
 */
const GENERIC_COPY: Readonly<Record<ProblemCode, string>> = {
  'source-absent': 'This folder does not exist.',
  'source-unreadable': 'This folder could not be read.',
  'parse-error': 'The file could not be parsed.',
  'missing-manifest': 'There is no manifest in this folder.',
  'missing-required-field': 'A required field is missing.',
  'name-mismatch': 'The name does not follow this agent’s rule for the folder name.',
  'entry-invalid': 'This entry is not valid for this agent.',
  'encoding-invalid': 'The file is not valid UTF-8.',
  'escaping-symlink': 'A symlink resolves outside the folder.',
  'too-large': 'This resource is larger than the app will read.',
  'truncated-listing': 'Some entries in this folder were not read.',
  unclassified: 'This resource could not be read.',
}

const KIND_COPY: Readonly<Record<ResourceKind, Partial<Record<ProblemCode, string>>>> = {
  skill: {
    'parse-error': 'The frontmatter could not be parsed.',
    'missing-manifest': 'There is no SKILL.md in this folder.',
    'missing-required-field': 'A required frontmatter field is missing.',
    'name-mismatch': 'The frontmatter name does not follow this agent’s rule for the folder name.',
    'escaping-symlink': 'A symlink resolves outside the skills folder.',
    'too-large': 'This skill is larger than the app will read.',
  },
  plugin: {
    'parse-error': 'The plugin manifest could not be parsed.',
    'missing-manifest': 'There is no plugin manifest in this folder.',
    'missing-required-field': 'The plugin manifest has no name.',
    'escaping-symlink': 'A symlink resolves outside the plugin folder.',
    'too-large': 'This plugin is larger than the app will read.',
  },
  mcp: {
    'parse-error': 'This configuration file could not be parsed.',
    'too-large': 'This configuration file is larger than the app will read.',
  },
}

export const problemCodeCopy = (code: ProblemCode, kind: ResourceKind = 'skill'): string =>
  KIND_COPY[kind][code] ?? GENERIC_COPY[code]

export const problemCopy = (problem: Problem, kind: ResourceKind = 'skill'): string =>
  problemCodeCopy(problem.code, kind)
