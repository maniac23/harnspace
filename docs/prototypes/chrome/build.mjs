#!/usr/bin/env node
// Generates tokens.css from ../../../src/tokens/tokens.json. Zero dependencies, no build step.
// Usage: node build.mjs   (writes tokens.css beside this file)
//
// A copy of the visual-language prototype's builder rather than a shared module:
// both prototypes are disposable, and a shared dependency would be one more thing
// to keep alive than either page is worth. If the token file gains a shape this
// script cannot emit, fix it here and there in the same change.
//
// Themes are emitted as one block per theme and nothing else: the app sets
// `data-theme` on <html> before first paint (nativeTheme). There is no
// prefers-color-scheme block on purpose — a second copy of the dark values is
// a second source of truth.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
// The canonical token file lives with the design docs, not with the prototype.
const tokens = JSON.parse(readFileSync(join(here, '..', '..', '..', 'src', 'tokens', 'tokens.json'), 'utf8'))

const fails = []

function px(value) {
  return `${value}px`
}

function themeBlock(name) {
  const color = tokens.color[name]
  const lines = Object.entries(color).map(([key, value]) => `  --color-${key}: ${value};`)
  return `[data-theme="${name}"] {\n${lines.join('\n')}\n}`
}

for (const theme of ['light', 'dark']) {
  if (!tokens.color[theme]) fails.push(`missing color theme: ${theme}`)
}
const lightKeys = Object.keys(tokens.color.light ?? {}).sort().join(',')
const darkKeys = Object.keys(tokens.color.dark ?? {}).sort().join(',')
if (lightKeys !== darkKeys) fails.push('light and dark define different colour keys')

const structural = []

structural.push('  /* type families */')
for (const [key, value] of Object.entries(tokens.type.family)) {
  structural.push(`  --font-${key}: ${value};`)
}

structural.push('', '  /* type scale */')
for (const [name, v] of Object.entries(tokens.type.scale)) {
  const family = name === 'mono' ? 'var(--font-mono)' : 'var(--font-ui)'
  structural.push(`  --type-${name}: ${v.weight} ${px(v.size)}/${px(v.lineHeight)} ${family};`)
  structural.push(`  --type-${name}-size: ${px(v.size)};`)
}

structural.push('', '  /* type tracking */')
structural.push(`  --tracking-overline: ${tokens.type.tracking.overline}em;`)

structural.push('', '  /* space */')
for (const [key, value] of Object.entries(tokens.space)) {
  structural.push(`  --space-${key}: ${px(value)};`)
}

structural.push('', '  /* sizes */')
for (const [key, value] of Object.entries(tokens.size)) {
  structural.push(`  --size-${key}: ${px(value)};`)
}

structural.push('', '  /* radii */')
for (const [key, value] of Object.entries(tokens.radius)) {
  structural.push(`  --radius-${key}: ${px(value)};`)
}

structural.push('', '  /* elevation */')
for (const [key, value] of Object.entries(tokens.elevation)) {
  // The app namespaces tokens with `--ds-`; this page does not. The one
  // elevation that references another token is `flat`, so the edge lands on
  // this page's own border name rather than a namespace it never defines.
  const shadow = value.replaceAll('var(--ds-border)', 'var(--color-border)')
  if (shadow.includes('--ds-')) fails.push(`unmapped token reference in elevation.${key}: ${value}`)
  structural.push(`  --shadow-${key}: ${shadow};`)
}

structural.push('', '  /* motion */')
for (const key of ['fast', 'base', 'large', 'max', 'reduced']) {
  structural.push(`  --motion-${key}: ${tokens.motion[key]}ms;`)
}
for (const key of ['ease-enter', 'ease-exit']) {
  structural.push(`  --ease-${key.replace('ease-', '')}: ${tokens.motion[key]};`)
}

structural.push('', '  /* glass */')
structural.push(`  --glass-blur: ${px(tokens.glass.blur)};`)
structural.push(`  --glass-saturate: ${tokens.glass.saturate}%;`)
structural.push(`  --glass-scroll-edge: ${px(tokens.glass['scroll-edge'])};`)
structural.push(`  --traffic-x: ${px(tokens.glass.trafficLightPosition.x)};`)
structural.push(`  --traffic-y: ${px(tokens.glass.trafficLightPosition.y)};`)

structural.push('', '  /* window chrome (the window server\'s colours) */')
for (const [key, value] of Object.entries(tokens.color.chrome)) {
  structural.push(`  --color-chrome-${key}: ${value};`)
}

const css = `/* Generated from tokens.json by build.mjs — do not edit. */

:root {
${structural.join('\n')}
}

${themeBlock('light')}

${themeBlock('dark')}

@media (prefers-reduced-motion: reduce) {
  :root {
    --motion-fast: ${tokens.motion.reduced}ms;
    --motion-base: ${tokens.motion.reduced}ms;
    --motion-large: ${tokens.motion.reduced}ms;
  }
}
`

if (fails.length > 0) {
  console.error('tokens.json is invalid:\n  ' + fails.join('\n  '))
  process.exit(1)
}

writeFileSync(join(here, 'tokens.css'), css)
console.log(`tokens.css written (${css.split('\n').length} lines)`)
