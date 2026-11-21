import type { ReadSource } from '../types'
import { readSkillDirectorySource } from '../skill-source'

/** Claude Code uses the shared `skill-dir` layout unchanged. */
export const readClaudeCodeSource: ReadSource = (source, environment) => readSkillDirectorySource(source, environment)
