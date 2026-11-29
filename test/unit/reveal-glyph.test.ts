import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * A reveal action opens a path in Finder, so every one of them is a
 * `RevealButton` and the folder glyph lives in that component and nowhere
 * else. The rule is a shape rather than a judgement call, and a view added
 * later is exactly the place it gets forgotten, so it is checked against the
 * source: mounting every view to look for one glyph costs more than reading
 * them.
 */
const ROOT = 'src/renderer/src'
const COMPONENT = join(ROOT, 'components/RevealButton/RevealButton.vue')
const SKILL_SOURCE_REVEAL = join(ROOT, 'components/SkillSourceReveal/SkillSourceReveal.vue')

const vueFiles = (directory: string): string[] =>
  readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) return vueFiles(path)
    return path.endsWith('.vue') ? [path] : []
  })

const files = vueFiles(ROOT)

// Opening tags only, quoted attribute values skipped, so a future non-self-closing
// `<RevealButton …></RevealButton>` still counts instead of vanishing from the guard.
const REVEAL_BUTTON = /<RevealButton\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g

const usages = files.flatMap((file) =>
  [...readFileSync(file, 'utf8').matchAll(REVEAL_BUTTON)].map((match) => ({
    file,
    attributes: match[1] as string,
  })),
)

// The old, glyph-agnostic shape of a reveal. None may remain: a hand-rolled one
// with no glyph would otherwise pass every assertion below.
const BUTTON = /<(Button|button)\b([^>]*)>([\s\S]*?)<\/\1>/g
const TAGS = /<[^>]*>/g

const rawReveals = files.flatMap((file) =>
  [...readFileSync(file, 'utf8').matchAll(BUTTON)]
    .map((match) => ({
      file,
      text: (match[3] as string).replace(TAGS, '').trim(),
      attributes: match[2] as string,
    }))
    .filter((button) => `${button.attributes} ${button.text}`.includes('Reveal')),
)

describe('every reveal is the shared RevealButton', () => {
  it('finds the reveal buttons in the views', () => {
    expect(usages.length).toBeGreaterThan(15)
  })

  it.each(usages.map((usage, index) => [`${usage.file} #${index}`, usage] as const))('%s', (_label, usage) => {
    const isIconOnly = /\bis-icon-only\b/.test(usage.attributes)
    const hasLabel = /(^|\s):?label=/.test(usage.attributes)
    const hasAccessibleName = /(^|\s):?accessible-name=/.test(usage.attributes)

    if (isIconOnly) {
      expect(hasLabel, usage.file).toBe(false)
      expect(hasAccessibleName, usage.file).toBe(true)
    } else {
      expect(hasLabel, usage.file).toBe(true)
    }
  })

  it('leaves no hand-rolled reveal behind', () => {
    expect(rawReveals).toEqual([])
  })

  it('draws the glyph once per form in the component', () => {
    const source = readFileSync(COMPONENT, 'utf8')

    expect(source.match(/<FolderOpen/g)).toHaveLength(2)
    expect(source).toContain(':stroke-width="1.5"')
    expect(source).toContain('aria-hidden="true"')
  })

  it('builds the skill source reveal on the shared component', () => {
    const source = readFileSync(SKILL_SOURCE_REVEAL, 'utf8')

    expect(source).toContain('<RevealButton')
    expect(source).not.toContain('FolderOpen')
    expect(source).not.toContain('<Button')
  })

  it('leaves no external-link glyph behind', () => {
    const offenders = files.filter((file) => readFileSync(file, 'utf8').includes('ExternalLink'))

    expect(offenders).toEqual([])
  })
})
