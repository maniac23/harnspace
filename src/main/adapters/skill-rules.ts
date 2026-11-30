import type { AgentId } from '../../shared/agents'
import { claudeCodeSkillRules } from './claude-code/codecs'
import { codexSkillRules } from './codex/codecs'
import { copilotVscodeSkillRules } from './copilot-vscode/codecs'
import { cursorSkillRules } from './cursor/codecs'
import { opencodeSkillRules } from './opencode/codecs'
import type { SkillRules } from './skill-source'

/**
 * The target agent decides what its own manifest must say. The write path asks
 * these rules before copying, so a source the follow-up scan would call Broken
 * never reaches backup. Exhaustive, so adding an agent cannot skip them.
 */
export const SKILL_RULES: Readonly<Record<AgentId, SkillRules>> = {
  'claude-code': claudeCodeSkillRules,
  codex: codexSkillRules,
  opencode: opencodeSkillRules,
  cursor: cursorSkillRules,
  'copilot-vscode': copilotVscodeSkillRules,
}
