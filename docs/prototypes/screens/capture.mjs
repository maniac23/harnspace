#!/usr/bin/env node
// Screenshots of the section prototypes in every state they have, in both
// themes, plus the shots a still is needed for: the focus ring, the pinned
// banner, keyboard behaviour and the rail. Run by `pnpm prototypes:shots`.
//
// The PNGs land in `test-results/prototypes/<screen>/` and are never committed:
// a prototype is judged by eye, in both themes, and the screenshots are the
// review artefacts (`#75`, Testing Decisions).
//
// The states come from each page's own bar, not from a list here, so a state a
// screen gains is captured without this script changing. Chrome is the system's
// installed browser: a docs page needs no Playwright browser download, and the
// app's own e2e seam is the packaged Electron build.

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const here = fileURLToPath(new URL('.', import.meta.url))
const outputRoot = join(process.cwd(), 'test-results', 'prototypes')
const themes = ['light', 'dark']
// The rail's own travel is the shell's 280ms, and its midpoint is when the row
// layout changes. A still has to be taken after the end, not only after the
// browser has settled the CSS transition.
const RAIL_SETTLE_MS = 320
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

const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
const page = await context.newPage()

const failures = []
page.on('pageerror', (error) => failures.push(`page error: ${error.message}`))
page.on('console', (message) => {
  if (message.type() === 'error') failures.push(`console error: ${message.text()}`)
})

const shot = async (outputDir, name, theme) => {
  const file = join(outputDir, `${name}-${theme}.png`)
  await page.screenshot({ path: file, animations: 'disabled' })
  console.log(file)
}

/** The focus ring, a scrolled pinned banner, and the rail at both header positions. */
const dashboardShots = async (outputDir, theme) => {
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
  await shot(outputDir, 'focus-attention', theme)

  // The pinned banner stays above the content it qualifies. A shorter window
  // with the scroller at its end is what makes that visible in a still.
  await page.click('[data-state="failed-scan"]')
  await page.setViewportSize({ width: 1280, height: 520 })
  await page.evaluate(() => {
    const scroller = document.querySelector('[data-scroller]')
    if (scroller !== null) scroller.scrollTop = scroller.scrollHeight
  })
  await page.waitForTimeout(120)
  await shot(outputDir, 'failed-scan-scrolled', theme)
  await page.setViewportSize({ width: 1280, height: 900 })

  // The rail at both header positions: no banner, and the banner that shifts
  // the header — and its toggle — down by its own height (ADR 0014).
  for (const state of ['attention', 'failed-scan']) {
    await page.click(`[data-state="${state}"]`)
    await page.click('[data-rail-toggle]')
    await page.waitForTimeout(RAIL_SETTLE_MS)
    await shot(outputDir, `rail-${state}`, theme)
    await page.click('[data-rail-toggle]')
  }
}

/** The three selection shapes, the two Esc meanings, the row menu and the rail. */
const skillsShots = async (outputDir, theme) => {
  // The focus ring, reached with the keyboard so it is `:focus-visible`.
  await page.click('[data-state="selected"]')
  await page.click('[data-testid="skills-filter"]')
  for (let tabs = 0; tabs < 20; tabs += 1) {
    await page.keyboard.press('Tab')
    const isRow = await page.evaluate(() => document.activeElement?.hasAttribute('data-skill-key') ?? false)
    if (isRow) break
  }
  await page.waitForTimeout(60)
  const focusedRow = await page.evaluate(() => document.activeElement?.getAttribute('data-skill-key') ?? null)
  if (focusedRow === null) failures.push('skills: Tab from the filter did not reach a row')
  await shot(outputDir, 'focus-row', theme)

  // Arrow keys move the selection and replace the history entry. A row click
  // is a link and may push; the arrows after it must not add another entry.
  await page.click('[data-state="selected"]')
  await page.click('[data-skill-key="code-review"]')
  await page.mouse.move(0, 0)
  await page.waitForTimeout(60)
  const before = await page.evaluate(() => history.length)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(80)
  const after = await page.evaluate(() => history.length)
  if (after !== before) failures.push(`skills: arrow keys changed history ${before} → ${after}`)
  const currentRow = await page.evaluate(
    () => document.querySelector('[aria-current="page"][data-skill-key]')?.getAttribute('data-skill-key') ?? null,
  )
  if (currentRow !== 'deploy / staging') failures.push(`skills: two arrows from code-review landed on ${currentRow}`)
  await shot(outputDir, 'arrow-selection', theme)

  // `Esc` does exactly one thing: the filter first, the selection second.
  await page.click('[data-state="filter-empty"]')
  await page.click('[data-testid="skills-filter"]')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(60)
  const filterValue = await page.inputValue('[data-testid="skills-filter"]')
  if (filterValue !== '') failures.push('skills: the first Esc did not clear the filter')
  await shot(outputDir, 'esc-filter', theme)

  await page.keyboard.press('Escape')
  await page.waitForTimeout(60)
  if (!page.url().endsWith('#/skills')) failures.push(`skills: the second Esc did not clear the selection (${page.url()})`)
  await shot(outputDir, 'esc-selection', theme)

  // The row menu, where `Install to another agent…` and `Remove…` live.
  await page.click('[data-state="selected"]')
  await page.click('[data-testid="installation-actions"]')
  await page.waitForTimeout(60)
  await shot(outputDir, 'installation-menu', theme)

  // The install flow past the bar: the header chooses an agent, and the agent
  // previews the plan before any write starts. A state alone would not prove
  // the two controls are connected.
  await page.click('[data-state="selected"]')
  await page.click('[data-testid="skills-install"]')
  await page.waitForSelector('[data-testid="install-target"]')
  await page.click('[data-testid="install-target"][data-agent-id="codex"]')
  await page.waitForSelector('[data-testid="write-sheet"][data-phase="preview"]')
  await shot(outputDir, 'install-flow', theme)

  // Remove past the bar: the card names the copy, so its preview is the only
  // place the destructive action exists.
  await page.click('[data-state="selected"]')
  await page.click('[data-skill-key="figma-to-code"]')
  await page.click('[data-testid="installation-actions"]')
  await page.waitForSelector('[data-testid="installation-remove"]')
  await page.click('[data-testid="installation-remove"]')
  await page.waitForSelector('[data-testid="remove-paths"]')
  await shot(outputDir, 'remove-flow', theme)

  // The remove sheet's cap: 200 paths drawn, then the true remainder. A still
  // of the top of the list cannot show the sentence at its end.
  await page.click('[data-state="remove-preview"]')
  await page.evaluate(() => {
    const paths = document.querySelector('[data-testid="remove-paths"]')
    if (paths !== null) paths.scrollTop = paths.scrollHeight
  })
  await page.waitForTimeout(60)
  await shot(outputDir, 'remove-paths-end', theme)

  // The rail with the split inside it, not an empty shell.
  await page.click('[data-state="selected"]')
  await page.click('[data-rail-toggle]')
  await page.waitForTimeout(RAIL_SETTLE_MS)
  await shot(outputDir, 'rail', theme)
  await page.click('[data-rail-toggle]')
}

/** The keyboard on a row link, the long-description scroll, the linked agent, the list end and the rail. */
const pluginsShots = async (outputDir, theme) => {
  // The focus ring, reached with the keyboard so it is `:focus-visible`.
  await page.click('[data-state="selected"]')
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  let hasRowFocus = false
  for (let tabs = 0; tabs < 80; tabs += 1) {
    await page.keyboard.press('Tab')
    hasRowFocus = await page.evaluate(
      () => document.activeElement?.getAttribute('data-testid') === 'plugin-row-link',
    )
    if (hasRowFocus) break
  }
  if (!hasRowFocus) failures.push('plugins: Tab did not reach a row link')
  await page.waitForTimeout(60)
  await shot(outputDir, 'focus-row', theme)

  // The long description is clamped in the list and wraps whole in the detail;
  // a still of the top of the detail cannot show where it ends.
  await page.click('[data-state="long-description"]')
  await page.evaluate(() => {
    const pane = document.querySelector('[data-testid="plugins-detail-pane"]')
    if (pane !== null) pane.scrollTop = pane.scrollHeight
  })
  await page.waitForTimeout(80)
  await shot(outputDir, 'long-description-scrolled', theme)

  // A prototype-only query narrows the list to one agent and leaves the
  // detail on its placeholder, so the agent chip can be judged on its own.
  await page.goto(new URL('plugins/#/plugins?agent=codex&source=plugins-root', localUrl).href, {
    waitUntil: 'networkidle',
  })
  await page.click(`[data-theme-set="${theme}"]`)
  await page.waitForSelector('[data-facet="codex"]')
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  await shot(outputDir, 'agent-query', theme)
  await page.waitForTimeout(1700)

  // The end of the ordinary list, where the summary-only module and the long
  // name sit.
  await page.click('[data-state="nothing-selected"]')
  await page.evaluate(() => {
    const rows = document.querySelector('[data-testid="plugins-rows-area"]')
    if (rows !== null) rows.scrollTop = rows.scrollHeight
  })
  await page.waitForTimeout(80)
  await shot(outputDir, 'list-end', theme)
  await page.evaluate(() => {
    const rows = document.querySelector('[data-testid="plugins-rows-area"]')
    if (rows !== null) rows.scrollTop = 0
  })

  // The rail with the split inside it, not an empty shell.
  await page.click('[data-state="selected"]')
  await page.click('[data-rail-toggle]')
  await page.waitForTimeout(RAIL_SETTLE_MS)
  await shot(outputDir, 'rail', theme)
  await page.click('[data-rail-toggle]')
}

/** The row link's focus ring, the copy interaction, the detail's end and the rail. */
const mcpShots = async (outputDir, theme) => {
  // The filter is the row link's keyboard neighbour, so one Tab proves the
  // table is reachable without guessing how many sidebar stops come first.
  await page.click('[data-state="table"]')
  await page.waitForSelector('[data-testid="mcp-filter"]')
  await page.click('[data-testid="mcp-filter"]')
  await page.keyboard.press('Tab')
  const hasRowFocus = await page.evaluate(
    () => document.activeElement?.getAttribute('data-testid') === 'mcp-name',
  )
  if (!hasRowFocus) failures.push('mcp: Tab from the filter did not reach a row name')
  await page.waitForTimeout(60)
  await shot(outputDir, 'focus-row', theme)

  // The copy succeeds, and the panel says the values stayed masked. The
  // failure is a bar state because a still has to show the sentence too.
  await page.click('[data-state="drilldown"]')
  await page.waitForSelector('[data-testid="mcp-copy"]')
  await page.click('[data-testid="mcp-copy"][data-agent="claude-code"]')
  await page.waitForTimeout(60)
  await shot(outputDir, 'copied-click', theme)

  // The end of the longest drill-down: the snippet, where the mask's wire shape
  // and the surrounding fields are judged together.
  await page.click('[data-state="drilldown"]')
  await page.waitForSelector('[data-testid="mcp-detail-scroll"]')
  await page.evaluate(() => {
    const scroller = document.querySelector('[data-testid="mcp-detail-scroll"]')
    if (scroller !== null) scroller.scrollTop = scroller.scrollHeight
  })
  await page.waitForTimeout(80)
  await shot(outputDir, 'detail-end', theme)

  // The rail with the table inside it, not an empty shell.
  await page.click('[data-state="table"]')
  await page.waitForSelector('[data-testid="mcp-table"]')
  await page.click('[data-rail-toggle]')
  await page.waitForTimeout(RAIL_SETTLE_MS)
  await shot(outputDir, 'rail', theme)
  await page.click('[data-rail-toggle]')
}

/** The unreadable and read-only cards, the shared compatibility rows, the list end and the rail. */
const agentsShots = async (outputDir, theme) => {
  const scrollToAgent = async (agentId) => {
    await page.evaluate((id) => {
      document.querySelector(`[data-agent-id="${id}"]`)?.scrollIntoView({ block: 'start' })
    }, agentId)
    await page.waitForTimeout(80)
  }

  // Cursor and Copilot are fifth and sixth in registry order, below the fold.
  // Their cards are where read-only capability is visible on all three kinds.
  await page.click('[data-state="read-only"]')
  await page.click('[data-rail-toggle]')
  await page.waitForTimeout(RAIL_SETTLE_MS)
  await scrollToAgent('cursor')
  await shot(outputDir, 'read-only-card', theme)
  await page.click('[data-rail-toggle]')

  // The unreadable kind degrades one card in place; a top-of-page still would
  // not show which card or which sentence.
  await page.click('[data-state="unreadable"]')
  await scrollToAgent('cursor')
  await shot(outputDir, 'unreadable-card', theme)

  // OpenCode and Cursor list the same compatibility folders; both cards have
  // to be in the still for that to be judged.
  await page.click('[data-state="compat-sources"]')
  await scrollToAgent('opencode')
  await shot(outputDir, 'compat-sources-cards', theme)

  // Copilot's two root folders and the second MCP source sit at the list end.
  await page.click('[data-state="ordinary"]')
  await page.evaluate(() => {
    const scroller = document.querySelector('[data-scroller]')
    if (scroller !== null) scroller.scrollTop = scroller.scrollHeight
  })
  await page.waitForTimeout(80)
  await shot(outputDir, 'list-end', theme)

  // The rail with the cards inside it, not an empty shell.
  await page.evaluate(() => {
    const scroller = document.querySelector('[data-scroller]')
    if (scroller !== null) scroller.scrollTop = 0
  })
  await page.click('[data-rail-toggle]')
  await page.waitForTimeout(RAIL_SETTLE_MS)
  await shot(outputDir, 'rail', theme)
  await page.click('[data-rail-toggle]')
}

/** The sections below the fold, the zero-agent fix, the backup states and the rail. */
const settingsShots = async (outputDir, theme) => {
  const scrollTo = async (selector) => {
    await page.evaluate((target) => {
      document.querySelector(target)?.scrollIntoView({ block: 'start' })
    }, selector)
    await page.waitForTimeout(100)
  }

  const resetScroll = async () => {
    await page.evaluate(() => {
      const scroller = document.querySelector('[data-scroller]')
      if (scroller !== null) scroller.scrollTop = 0
    })
    await page.waitForTimeout(80)
  }

  const selectState = async (state) => {
    await page.click(`[data-state="${state}"]`)
    await page.waitForTimeout(80)
  }

  // The theme `Select` is the app preference, not the apparatus palette. The
  // ring is reached the way a keyboard user reaches it; script focus does not
  // match `:focus-visible`.
  await selectState('ordinary')
  await resetScroll()
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  let reachedTheme = false
  for (let tabs = 0; tabs < 120; tabs += 1) {
    await page.keyboard.press('Tab')
    reachedTheme = await page.evaluate(
      () => document.activeElement?.getAttribute('data-testid') === 'settings-theme',
    )
    if (reachedTheme) break
  }
  if (!reachedTheme) failures.push('settings: Tab did not reach the Theme select')
  await shot(outputDir, 'focus-theme', theme)

  // One page, four sections: a still of the top cannot show Agents, Backups or
  // About, so each is captured where its rows begin.
  for (const section of ['agents', 'backups', 'about']) {
    await selectState('ordinary')
    await scrollTo(`[data-testid="settings-${section}-section"]`)
    await shot(outputDir, `${section}-section`, theme)
  }

  // Canonical 4: the warning and the checkboxes that fix it are one still.
  await selectState('no-agents')
  await scrollTo('[data-testid="settings-agents-section"]')
  await shot(outputDir, 'no-agents', theme)

  // Canonical 6: the warning names the folder the scan could not read.
  await selectState('unreadable')
  await scrollTo('[data-testid="settings-general-section"]')
  await shot(outputDir, 'unreadable-source', theme)

  // Canonical 8: the failed restore keeps its backup directly below the notice.
  await selectState('write-failed')
  await scrollTo('[data-testid="settings-backups-section"]')
  await shot(outputDir, 'restore-failed', theme)

  // An empty list carries its reason, not a blank card.
  await selectState('empty-backups')
  await scrollTo('[data-testid="settings-backups-section"]')
  await shot(outputDir, 'empty-backups', theme)

  // F-10: the corrected retention sentence sits beside the count.
  await selectState('pruned')
  await scrollTo('[data-testid="settings-backups-section"]')
  await shot(outputDir, 'pruned', theme)

  // `Manifest unreadable` is a row state, with Reveal and Delete only.
  await selectState('unreadable-backup')
  await scrollTo('[data-testid="settings-backups-section"]')
  await shot(outputDir, 'unreadable-backup', theme)

  // The selected rows and the read-only reason that explains them are one still.
  await selectState('read-only')
  await scrollTo('[data-testid="settings-agents-section"]')
  await shot(outputDir, 'read-only', theme)

  // Both diagnostics outcomes are feedback, not a state of their own.
  for (const outcome of ['copied', 'failed']) {
    await selectState(`diagnostics-${outcome}`)
    await scrollTo('[data-testid="settings-about-section"]')
    await shot(outputDir, `diagnostics-${outcome}`, theme)
  }

  // The rail with the sections inside it, not an empty shell.
  await selectState('ordinary')
  await resetScroll()
  await page.click('[data-rail-toggle]')
  await page.waitForTimeout(RAIL_SETTLE_MS)
  await shot(outputDir, 'rail', theme)
  await page.click('[data-rail-toggle]')

  await resetScroll()
  await selectState('ordinary')
  await resetScroll()
}

/** The disclosure above the fold, the keyboard route to Skip, the blocked footer, the retry and re-entry. */
const setupShots = async (outputDir, theme) => {
  const scrollSetup = async (position) => {
    await page.evaluate(
      (toBottom) => {
        const scroller = document.querySelector('[data-scroller]')
        if (scroller !== null) scroller.scrollTop = toBottom ? scroller.scrollHeight : 0
      },
      position === 'bottom',
    )
    await page.waitForTimeout(position === 'bottom' ? 80 : 60)
  }

  // F-05 as a state: the sentence that nothing has been read is above the
  // folders it is about, and the scan is a later step in the same still.
  await page.click('[data-state="disclosure"]')
  await page.waitForSelector('[data-testid="setup-disclosure-before"]')
  await scrollSetup('top')
  await shot(outputDir, 'disclosure-before-read', theme)

  // Setup has no sidebar, so the page header's Skip is the first action after
  // the apparatus. Reaching it with Tab proves the sequence is keyboard-reachable.
  await page.click('[data-state="agents"]')
  await page.waitForSelector('[data-testid="setup-step-agents"]')
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  let reachedSkip = false
  for (let tabs = 0; tabs < 40; tabs += 1) {
    await page.keyboard.press('Tab')
    reachedSkip = await page.evaluate(
      () => document.activeElement?.getAttribute('data-testid') === 'setup-skip',
    )
    if (reachedSkip) break
  }
  if (!reachedSkip) failures.push('setup: Tab did not reach Skip setup')
  await shot(outputDir, 'focus-skip', theme)

  // The reason belongs beside the blocked action, not only in a disabled
  // attribute. The footer is below the fold at this window height.
  await page.click('[data-state="no-agents"]')
  await page.waitForSelector('[data-testid="setup-blocked-reason"]')
  await scrollSetup('bottom')
  await shot(outputDir, 'no-agents-blocked', theme)

  // A machine with no agents at all is not blocked: finishing is the same
  // Dashboard of zeroes. The explanation and Continue are at the footer.
  await page.click('[data-state="zero-agents"]')
  await page.waitForSelector('[data-testid="setup-zero-agents"]')
  const continueDisabled = await page.locator('[data-testid="setup-next"]').isDisabled()
  if (continueDisabled) failures.push('setup: zero-agent step disabled Continue instead of finishing')
  await scrollSetup('bottom')
  await shot(outputDir, 'zero-agents-finish', theme)

  // The failure offers Retry and says the choice and theme were kept.
  await page.click('[data-state="scan-failed"]')
  await page.waitForSelector('[data-testid="setup-scan-failure"]')
  const retryCount = await page.locator('[data-testid="setup-scan-retry"]').count()
  if (retryCount === 0) failures.push('setup: the failed scan has no Retry scan')
  await scrollSetup('top')
  await shot(outputDir, 'scan-failed-retry', theme)

  // Re-entry is the same sequence entered from Settings → About, with the safe
  // promise above the steps rather than in a help article. Walking the route
  // proves the action exists, not just the state the bar can draw.
  await page.click('[data-state="disclosure"]')
  await page.evaluate(() => {
    window.location.hash = '#/settings/about'
  })
  await page.getByRole('link', { name: 'Run setup again' }).click()
  await page.waitForSelector('[data-testid="setup-re-entry"]')
  await shot(outputDir, 're-entry-restart', theme)

  // The shipping PageHeader offers "Show sidebar" whenever the rail is
  // collapsed in local storage. Setup has no rail, so the page must not draw it.
  await page.evaluate(() => localStorage.setItem('agent-hub.sidebar-collapsed', 'true'))
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[data-state]')
  if ((await page.locator('button[aria-label="Show sidebar"]').count()) > 0) {
    failures.push('setup: PageHeader offered Show sidebar on a page with no navigation')
  }
}

/**
 * The chrome prototype is the shell reference and has no states bar, so it is
 * the one page whose palette is opened by a known control rather than read
 * from `[data-state]`. Its shots are the shell reference's palette; the
 * surface over a section screen is `skills`' own `palette` state. The page is
 * a standalone docs artefact, so it opens from disk, not from the Vite server
 * the section prototypes share.
 */
const chromePaletteShots = async () => {
  const outputDir = join(outputRoot, 'chrome')
  mkdirSync(outputDir, { recursive: true })

  await page.goto(pathToFileURL(join(here, '..', 'chrome', 'index.html')).href, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)

  for (const theme of themes) {
    await page.click(`[data-k="theme"][data-v="${theme}"]`)
    await page.click('[data-toggle="palette"]')
    await page.waitForSelector('#palette', { state: 'visible' })
    await shot(outputDir, 'palette', theme)
    await page.keyboard.press('Escape')
  }
}

const pages = [
  { name: 'dashboard', entry: 'dashboard/', shots: dashboardShots },
  { name: 'skills', entry: 'skills/', shots: skillsShots },
  { name: 'plugins', entry: 'plugins/', shots: pluginsShots },
  { name: 'mcp', entry: 'mcp/', shots: mcpShots },
  { name: 'agents', entry: 'agents/', shots: agentsShots },
  { name: 'settings', entry: 'settings/', shots: settingsShots },
  { name: 'setup', entry: 'setup/', shots: setupShots },
]

try {
  for (const definition of pages) {
    const outputDir = join(outputRoot, definition.name)
    mkdirSync(outputDir, { recursive: true })

    await page.goto(new URL(definition.entry, localUrl).href, { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-state]')
    await page.evaluate(() => document.fonts.ready)

    const states = await page.$$eval('[data-state]', (nodes) => nodes.map((node) => node.dataset.state))
    console.log(`${definition.name}: ${states.length} states × ${themes.length} themes → ${outputDir}`)

    for (const theme of themes) {
      await page.click(`[data-theme-set="${theme}"]`)

      for (const state of states) {
        await page.click(`[data-state="${state}"]`)
        await page.waitForTimeout(60)
        await shot(outputDir, state, theme)
      }

      await definition.shots(outputDir, theme)
    }
  }

  await chromePaletteShots()
} finally {
  await browser.close()
  await server.close()
}
if (failures.length > 0) {
  console.error(`\nThe pages reported ${failures.length} problem(s):`)
  for (const failure of failures) console.error(`- ${failure}`)
  process.exitCode = 1
}
