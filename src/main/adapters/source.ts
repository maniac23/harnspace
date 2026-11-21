import type { ReadSource } from './types'
import { readMcpSource } from './mcp-source'
import { readPluginSource } from './plugin-source'
import { readSkillSource, type SkillRules } from './skill-source'

/**
 * One dispatcher for every adapter's `readSource`, so the only per-agent code a
 * codec holds is its manifest rules. A source's kind decides its reader; the
 * agent decides only what its frontmatter must contain.
 */
export const readSourceWith =
  (skillRules: SkillRules): ReadSource =>
  (source, environment) => {
    switch (source.kind) {
      case 'skill':
        return readSkillSource(source, environment, skillRules)
      case 'plugin':
        return readPluginSource(source, environment)
      case 'mcp':
        return readMcpSource(source, environment)
    }
  }
