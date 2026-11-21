import type { Installation } from '../../src/shared/scan'

/**
 * One Installation row for tests that need a scan's shape without a fixture
 * home. Defaults describe the ordinary case; each test names the field it cares
 * about rather than restating the rest.
 */
export const installation = (overrides: Partial<Installation> = {}): Installation => ({
  agentId: 'claude-code',
  sourceId: 'skills-native',
  role: 'native',
  kind: 'skill',
  name: 'deploy',
  resourcePath: '~/.claude/skills/deploy',
  resolvedPath: '/fixture/.claude/skills/deploy',
  status: 'detected',
  ...overrides,
})
