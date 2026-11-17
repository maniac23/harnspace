import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { developmentContentSecurityPolicy, productionContentSecurityPolicy } from '../../src/main/csp'

const HOST_DOCUMENT = new URL('../../docs/architecture/renderer-host.md', import.meta.url)

/** The policy as the normative document states it, read from its fenced block. */
const documentedPolicy = (): string => {
  const markdown = readFileSync(HOST_DOCUMENT, 'utf8')
  const block = /```\n([\s\S]*?)```/.exec(markdown.slice(markdown.indexOf('## The content security policy')))
  if (block?.[1] === undefined) throw new Error('renderer-host.md has no policy block')
  return block[1].replace(/^#.*$/gm, '').replace(/\s+/g, ' ').trim()
}

describe('the content security policy main ships', () => {
  it('is the directive table in renderer-host.md, so a loosened policy cannot pass review unseen', () => {
    expect(productionContentSecurityPolicy).toBe(documentedPolicy())
  })

  it('admits no inline script, no inline style and no connection', () => {
    expect(productionContentSecurityPolicy).toContain("connect-src 'none'")
    expect(productionContentSecurityPolicy).toContain("script-src 'self'")
    expect(productionContentSecurityPolicy).not.toContain('unsafe-inline')
    expect(productionContentSecurityPolicy).not.toContain('unsafe-eval')
  })

  it('differs in development by exactly the Vite dev-server relaxations', () => {
    expect(developmentContentSecurityPolicy).toBe(
      productionContentSecurityPolicy
        .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
        .replace("connect-src 'none'", 'connect-src ws://localhost:*'),
    )
  })
})
