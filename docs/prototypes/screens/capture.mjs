#!/usr/bin/env node
// Screenshots of the Dashboard prototype in every state it has, in both themes,
// plus the focus ring, the pinned banner while the content scrolls, and the rail
// at both header positions. Run by `pnpm prototypes:shots`.
//
// The PNGs land in `test-results/prototypes/dashboard/` and are never committed:
// a prototype is judged by eye, in both themes, and the screenshots are the
// review artefacts (`#75`, Testing Decisions).
//
// The states come from the page's own bar, not from a list here, so a state the
// screen gains is captured without this script changing. Chrome is the system's
// installed browser: a docs page needs no Playwright browser download, and the
// app's own e2e seam is the packaged Electron build.

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const here = fileURLToPath(new URL('.', import.meta.url))
const outputDir = join(process.cwd(), 'test-results', 'prototypes', 'dashboard')
const themes = ['light', 'dark']
const server = await createServer({
  configFile: join(here, 'vite.config.mts'),
  logLevel: 'error',
  server: { port: 5199 },
})

await server.listen()

const localUrl = server.resolvedUrls?.local?.[0]
if (localUrl === undefined) {
  await server.close()
  throw new Error('Vite did not report a local URL')
}

mkdirSync(outputDir, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
const page = await context.newPage()

const failures = []
page.on('pageerror', (error) => failures.push(`page error: ${error.message}`))
page.on('console', (message) => {
  if (message.type() === 'error') failures.push(`console error: ${message.text()}`)
})

try {
  await page.goto(new URL('dashboard/', localUrl).href, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-state]')
  await page.evaluate(() => document.fonts.ready)

  const states = await page.$$eval('[data-state]', (nodes) => nodes.map((node) => node.dataset.state))
  console.log(`${states.length} states × ${themes.length} themes → ${outputDir}`)

  for (const theme of themes) {
    await page.click(`[data-theme-set="${theme}"]`)

    for (const state of states) {
      await page.click(`[data-state="${state}"]`)
      await page.waitForTimeout(60)
      const file = join(outputDir, `${state}-${theme}.png`)
      await page.screenshot({ path: file, animations: 'disabled' })
      console.log(file)
    }

    // A screenshot cannot show that Tab reaches things unless something is
    // focused when it is taken. Script focus does not match `:focus-visible`,
    // so the ring is reached the way a keyboard user reaches it.
    await page.click('[data-state="attention"]')
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    })
    for (let tabs = 0; tabs < 40; tabs += 1) {
      await page.keyboard.press('Tab')
      const isRow = await page.evaluate(
        () => document.activeElement?.getAttribute('data-testid') === 'attention-link',
      )
      if (isRow) break
    }
    const focusFile = join(outputDir, `focus-attention-${theme}.png`)
    await page.screenshot({ path: focusFile, animations: 'disabled' })
    console.log(focusFile)

    // The pinned banner stays above the content it qualifies. A shorter window
    // with the scroller at its end is what makes that visible in a still.
    await page.click('[data-state="failed-scan"]')
    await page.setViewportSize({ width: 1280, height: 520 })
    await page.evaluate(() => {
      const scroller = document.querySelector('[data-scroller]')
      if (scroller !== null) scroller.scrollTop = scroller.scrollHeight
    })
    await page.waitForTimeout(120)
    const pinnedFile = join(outputDir, `failed-scan-scrolled-${theme}.png`)
    await page.screenshot({ path: pinnedFile, animations: 'disabled' })
    console.log(pinnedFile)
    await page.setViewportSize({ width: 1280, height: 900 })

    // The rail at both header positions: no banner, and the banner that shifts
    // the header — and its toggle — down by its own height (ADR 0014).
    for (const state of ['attention', 'failed-scan']) {
      await page.click(`[data-state="${state}"]`)
      await page.click('[data-rail-toggle]')
      await page.waitForTimeout(120)
      const railFile = join(outputDir, `rail-${state}-${theme}.png`)
      await page.screenshot({ path: railFile, animations: 'disabled' })
      console.log(railFile)
      await page.click('[data-rail-toggle]')
    }
  }
} finally {
  await browser.close()
  await server.close()
}

if (failures.length > 0) {
  console.error(`\nThe page reported ${failures.length} error(s):`)
  for (const failure of failures) console.error(`- ${failure}`)
  process.exitCode = 1
}
