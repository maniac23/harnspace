#!/usr/bin/env node
// The release-gate criteria sweep, measured on the packaged app (`docs/product/plan.md`, M6).
//
// Every number this prints is observed, never inferred: launch and warm start are
// timed from process spawn to a Dashboard whose counts came from main, the scan
// duration is the one main logged itself, filter latency is a DOM mutation timed
// in the renderer, and the offline assertion polls `lsof` for the life of a
// session. The home is the real one unless `--home` says otherwise; app data
// always goes to a throwaway directory, so the developer's own index, settings
// and backups are never touched. The one write is that throwaway index: a cold
// start clears its `last_scan` row exactly as `Settings → Reset index` does.
//
// Usage: node scripts/sweep.mjs [--part all|perf|offline|keyboard|states|index]
//   --home <path>   an alternate home (a fixture); default is the real home
//   --out <path>    where the JSON report is written
//
// It exits non-zero when a criterion misses, so a gate run cannot pass silently.

import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

import { _electron as electron } from '@playwright/test'

const args = new Map()
for (let index = 2; index < process.argv.length; index += 1) {
  const argument = process.argv[index]
  if (!argument.startsWith('--')) continue
  const value = process.argv[index + 1]
  if (value === undefined || value.startsWith('--')) {
    args.set(argument.slice(2), true)
  } else {
    args.set(argument.slice(2), value)
    index += 1
  }
}

const part = args.get('part') ?? 'all'
// No `--home`: the packaged app resolves the real home itself, which is the
// thing being measured. With `--home`, the whole launch reads that fixture.
const homeRoot = args.get('home') ?? null
if (homeRoot !== null && !isAbsolute(homeRoot)) {
  console.error(`--home must be absolute, got: ${JSON.stringify(homeRoot)}`)
  process.exit(2)
}
const outFile = resolve(args.get('out') ?? join('test-results', 'sweep', `${part}.json`))

const appBundle = join('dist', `mac${process.arch === 'arm64' ? '-arm64' : ''}`, 'Harnspace.app')
const executablePath = resolve(join(appBundle, 'Contents', 'MacOS', 'Harnspace'))
if (!existsSync(executablePath)) {
  console.error(`No packaged app at ${executablePath}. Run \`pnpm build:dir\` first.`)
  process.exit(1)
}

const report = {
  measuredAt: new Date().toISOString(),
  app: executablePath,
  home: homeRoot ?? 'real home (resolved by the app)',
  parts: {},
}

const log = (...values) => console.log(...values)

const freshDataDir = (label) => mkdtempSync(join(tmpdir(), `harnspace-sweep-${label}-`))

const launch = async (options) =>
  electron.launch({
    executablePath,
    env: {
      ...process.env,
      HARNSPACE_DATA_DIR: options.dataDir,
      ...(options.home === undefined ? {} : { HARNSPACE_HOME: options.home }),
    },
  })

const waitForDashboard = async (page, timeout = 30_000) => {
  await page.waitForFunction(
    () => {
      const skill = document.querySelector('[data-testid="dashboard-count-skill"]')
      const mcp = document.querySelector('[data-testid="dashboard-count-mcp"]')
      return /^\d+$/.test((skill?.textContent ?? '').trim()) && /^\d+$/.test((mcp?.textContent ?? '').trim())
    },
    undefined,
    { timeout },
  )
}

const waitForSetupOrDashboard = async (page) => {
  await page.waitForSelector('[data-testid="setup"], [data-testid="dashboard"]', { timeout: 30_000 })
  return (await page.locator('[data-testid="setup"]').count()) > 0
}

const completeSetupBySkip = async (page) => {
  // firstWindow() resolves when the window exists, not when its document has
  // rendered. Wait for the shell to say which screen it is before counting.
  await waitForSetupOrDashboard(page)
  while ((await page.locator('[data-testid="setup"]').count()) > 0) {
    await page.getByTestId('setup-skip').click()
    await page.waitForSelector('[data-testid="dashboard"], [data-testid="setup"]')
  }
}

const readAppState = (page) =>
  page.evaluate(async () => {
    const api = globalThis.harnspace
    return api.app.state()
  })

const logRecords = (dataDir) => {
  const file = join(dataDir, 'logs', 'main.log')
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line))
}

const installationsOf = (state) => {
  const scan = state?.scan
  if (scan === null || scan === undefined) return []
  return scan.installations
    .map((installation) => ({
      agentId: installation.agentId,
      sourceId: installation.sourceId,
      path: installation.resourcePath,
      status: installation.status,
    }))
    .sort((left, right) => installationKey(left).localeCompare(installationKey(right)))
}

const kindCountsOf = (state) => {
  const scan = state?.scan
  if (scan === null || scan === undefined) return null
  const ofKind = (kind) => scan.resources.filter((resource) => resource.kind === kind).length
  return {
    skill: ofKind('skill'),
    plugin: ofKind('plugin'),
    mcp: ofKind('mcp'),
    installations: scan.installations.length,
  }
}

const waitForExit = async (child, timeout = 5_000) => {
  const until = Date.now() + timeout
  while (child.exitCode === null && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  if (child.exitCode === null) child.kill('SIGKILL')
}

/**
 * Quit and close the app. On macOS the app deliberately outlives its windows,
 * so Playwright's close alone can leave the process holding the session's
 * single-instance lock; the next launch would then exit without a window.
 */
const closeApp = async (app) => {
  const child = app.process()
  await app.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined)
  await app.close().catch(() => undefined)
  await waitForExit(child)
}

const timeLaunch = async (options) => {
  const started = performance.now()
  const app = await launch(options)
  try {
    const page = await app.firstWindow()
    const spawned = performance.now() - started
    await completeSetupBySkip(page)
    await waitForDashboard(page)
    const dashboard = performance.now() - started
    const state = await readAppState(page)
    const records = logRecords(options.dataDir)
    const scans = records.filter((record) => record.event === 'scan-complete')
    const scan = scans.at(-1) ?? null
    const session = records.find((record) => record.event === 'session-start')
    return {
      spawned: round(spawned),
      dashboard: round(dashboard),
      scanMs: scan?.durationMs ?? null,
      scanCounts: scan?.counts ?? null,
      scanStatuses: scan?.statuses ?? null,
      scanProblems: scan?.problems ?? null,
      installs: installationsOf(state.data),
      counts: kindCountsOf(state.data),
      counters: state.data?.scan?.counters ?? null,
      agents: state.data?.scan?.agents ?? null,
      version: session?.appVersion ?? null,
      packaged: session?.isPackaged ?? null,
    }
  } finally {
    await closeApp(app)
  }
}

const round = (value) => Math.round(value * 10) / 10

const percentile = (values, fraction) => {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1))
  return round(sorted[index])
}

const summarise = (values) => ({
  n: values.length,
  min: round(Math.min(...values)),
  p50: percentile(values, 0.5),
  p95: percentile(values, 0.95),
  max: round(Math.max(...values)),
})

const installationKey = (row) => `${row.agentId}|${row.sourceId}|${row.path}`

/** One launch that skips Setup if it is there and settles on the Dashboard. */
const withDashboard = async (options, run) => {
  const app = await launch(options)
  try {
    const page = await app.firstWindow()
    await completeSetupBySkip(page)
    await waitForDashboard(page)
    return await run(page)
  } finally {
    await closeApp(app)
  }
}

/** Prepare a data dir whose Setup is already complete, so a cold launch lands on the Dashboard. */
const prepareDataDir = async (options) => withDashboard(options, () => undefined)

const clearIndexRow = (dataDir) => {
  const file = join(dataDir, 'index.sqlite')
  if (!existsSync(file)) return
  execFileSync('sqlite3', [file, 'delete from last_scan;'])
}

const removeIndexFile = (dataDir) => {
  for (const name of ['index.sqlite', 'index.sqlite-wal', 'index.sqlite-shm']) {
    rmSync(join(dataDir, name), { force: true })
  }
}

const buildSyntheticHome = (label, skillCount) => {
  const home = mkdtempSync(join(tmpdir(), `harnspace-sweep-${label}-home-`))
  mkdirSync(join(home, '.codex'), { recursive: true })
  for (let index = 0; index < skillCount; index += 1) {
    const directory = join(home, '.agents', 'skills', `skill-${String(index).padStart(4, '0')}`)
    mkdirSync(directory, { recursive: true })
    writeFileSync(
      join(directory, 'SKILL.md'),
      `---\nname: skill-${index}\ndescription: Synthetic skill ${index} for the scan budget.\n---\n\n# skill-${index}\n`,
    )
    for (let file = 1; file <= 4; file += 1) {
      writeFileSync(join(directory, `file-${file}.txt`), `payload ${index}/${file}\n`)
    }
  }
  return home
}

const buildNoAgentHome = () => mkdtempSync(join(tmpdir(), 'harnspace-sweep-no-agents-home-'))

// A home with one available agent and no resources: setup has something to
// pre-check, so every section reaches its "scanned, found nothing" state rather
// than the zero-agent "no agents selected" state.
const buildEmptyInventoryHome = () => {
  const home = mkdtempSync(join(tmpdir(), 'harnspace-sweep-empty-inventory-home-'))
  mkdirSync(join(home, '.codex'), { recursive: true })
  return home
}

const buildBrokenHome = () => {
  const home = mkdtempSync(join(tmpdir(), 'harnspace-sweep-broken-home-'))
  const directory = join(home, '.claude', 'skills', 'deploy')
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, 'SKILL.md'), '---\nname: deploy\ndescription: A readable skill.\n---\n')
  // One unreadable source per kind, so the sweep sees each section's error
  // state rather than only the first one it happens to reach.
  mkdirSync(join(home, '.claude', 'plugins'), { recursive: true })
  writeFileSync(
    join(home, '.claude.json'),
    JSON.stringify({ mcpServers: { github: { command: 'npx', args: ['-y', 'server-github'] } } }),
  )
  // A second, readable MCP source, so the unreadable one has a column to be
  // drawn beside rather than collapsing the screen into its empty state.
  mkdirSync(join(home, '.codex'), { recursive: true })
  writeFileSync(
    join(home, '.codex', 'config.toml'),
    '[mcp_servers.github]\ncommand = "npx"\nargs = ["-y", "server-github"]\n',
  )
  return {
    home,
    unreadable: [join(home, '.claude', 'skills'), join(home, '.claude', 'plugins'), join(home, '.claude.json')],
  }
}

const visit = async (page, route) => {
  await page.goto(`app://harnspace${route}`)
  await page.waitForSelector('main')
}

const withWindow = async (options, run) => {
  const app = await launch(options)
  try {
    return await run(await app.firstWindow())
  } finally {
    await closeApp(app)
  }
}

/** Visit each route and record the absent-content marker it renders. */
const sectionsOf = async (page, routes) => {
  const seen = {}
  for (const [route, testId] of routes) {
    await visit(page, route)
    seen[route] = {
      testId,
      seen: (await page.getByTestId(testId).count()) > 0,
      text: ((await page.getByTestId(testId).first().textContent()) ?? '').trim().slice(0, 200),
    }
  }
  return seen
}

/** The scan is cancellable: a cancelled pass is discarded, not stored. */
const measureCancel = async (page) => {
  return page.evaluate(async () => {
    const api = globalThis.harnspace
    const generation = async () => (await api.app.state()).data?.scan?.generation ?? null
    const attempts = []
    for (let index = 0; index < 3; index += 1) {
      const before = await generation()
      await api.scan.start()
      const started = performance.now()
      await api.scan.cancel()
      const cancelMs = performance.now() - started
      await new Promise((resolve) => setTimeout(resolve, 250))
      const after = await generation()
      attempts.push({ before, after, cancelMs: Math.round(cancelMs * 10) / 10, discarded: after === before })
    }
    return { attempts, discarded: attempts.filter((attempt) => attempt.discarded).length }
  })
}

/**
 * The renderer's own responsiveness during an on-demand 5,000-file scan: the
 * longest gap between animation frames while the state push re-renders 1,000
 * rows. Main scanning is a separate process, so this is what "the UI is never
 * blocked" means from the person's side.
 */
const measureUiBlock = async (page) => {
  return page.evaluate(async () => {
    const api = globalThis.harnspace
    const gaps = []
    let last = performance.now()
    let stopped = false
    const frame = () => {
      const now = performance.now()
      gaps.push(now - last)
      last = now
      if (!stopped) requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    await api.scan.start()
    await new Promise((resolve) => setTimeout(resolve, 600))
    stopped = true
    return { frames: gaps.length, maxGap: Math.round(Math.max(...gaps) * 10) / 10 }
  })
}

const measureFilter = async (page) => {
  await visit(page, '/skills')
  await page.waitForSelector('[data-testid="skills-filter"]')
  const queries = ['a', 's', 'e', 'de', 'rev', 'pl', 'skill', 'z']
  return page.evaluate(async (list) => {
    const round = (value) => Math.round(value * 10) / 10
    const input = document.querySelector('[data-testid="skills-filter"]')
    const pane = () => document.querySelector('[data-testid="skills-list"]')
    const rowCount = () => pane()?.querySelectorAll('[data-testid="skill-row"]').length ?? 0
    const rowsNow = () =>
      Array.from(pane()?.querySelectorAll('[data-testid="skill-row"]') ?? []).map((row) => ({
        name: row.querySelector('[data-testid="skill-name"]')?.textContent ?? '',
        description: row.querySelector('[data-testid="skill-description"]')?.textContent ?? '',
      }))
    const apply = (value) => {
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    // Vue flushes its render on a microtask; once it has run, the DOM is the
    // result of this keystroke. Paint is measured separately with one frame.
    const flush = async () => {
      for (let index = 0; index < 4; index += 1) await Promise.resolve()
    }
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()))

    apply('')
    await flush()
    const all = rowsNow()
    const results = []
    input.focus()
    for (const query of list) {
      apply('')
      await flush()
      const needle = query.toLowerCase()
      const expected = all.filter((row) => `${row.name} ${row.description}`.toLowerCase().includes(needle)).length
      const started = performance.now()
      apply(query)
      await flush()
      const ms = performance.now() - started
      await nextFrame()
      const paintMs = performance.now() - started
      results.push({ query, ms: round(ms), paintMs: round(paintMs), rows: rowCount(), expected })
    }
    apply('')
    await flush()
    return results
  }, queries)
}

const partPerf = async () => {
  const dataDir = freshDataDir('perf')
  const options = { dataDir }
  try {
    await prepareDataDir(options)

    const cold = []
    for (let index = 0; index < 5; index += 1) {
      clearIndexRow(dataDir)
      cold.push(await timeLaunch(options))
    }

    const warm = []
    for (let index = 0; index < 10; index += 1) {
      warm.push(await timeLaunch(options))
    }

    const all = [...cold, ...warm]
    const scanValues = all.map((run) => run.scanMs).filter((value) => value !== null)
    const last = warm.at(-1)

    // Filter: a warm launch on the real home, then again over the capped tree.
    const filter = await withDashboard(options, (page) => measureFilter(page))

    const syntheticHome = buildSyntheticHome('perf', 1_000)
    const syntheticDataDir = freshDataDir('perf-synthetic')
    let synthetic = null
    try {
      const syntheticOptions = { dataDir: syntheticDataDir, home: syntheticHome }
      const run = await timeLaunch(syntheticOptions)
      const filterRuns = await withDashboard(syntheticOptions, (page) => measureFilter(page))
      const files = countFiles(syntheticHome)
      const sounds = await withDashboard(syntheticOptions, async (page) => ({
        counts: kindCountsOf((await readAppState(page)).data),
        uiBlock: await measureUiBlock(page),
        cancel: await measureCancel(page),
      }))
      synthetic = { files, scan: run, filter: filterRuns, ...sounds }
    } finally {
      rmSync(syntheticHome, { recursive: true, force: true })
      rmSync(syntheticDataDir, { recursive: true, force: true })
    }

    const coldDashboard = cold.map((run) => run.dashboard)
    const warmDashboard = warm.map((run) => run.dashboard)
    const filterMs = filter.map((run) => run.ms)

    report.parts.perf = {
      version: last?.version ?? null,
      packaged: last?.packaged ?? null,
      coldDashboard: summarise(coldDashboard),
      warmDashboard: summarise(warmDashboard),
      scan: summarise(scanValues),
      filter: summarise(filterMs),
      filterRuns: filter,
      synthetic,
      counts: last?.counts ?? null,
      counters: last?.counters ?? null,
      statuses: last?.scanStatuses ?? null,
      problems: last?.scanProblems ?? null,
      installations: last?.installs?.length ?? null,
      agents: last?.agents?.length ?? null,
      criteria: {
        coldUnder5s: Math.max(...coldDashboard) <= 5_000,
        warmUnder2s: Math.max(...warmDashboard) <= 2_000,
        scanUnder3s: Math.max(...scanValues) <= 3_000,
        filterUnder100ms: Math.max(...filterMs) < 100,
        filterCountsMatch: filter.every((run) => run.rows === run.expected),
        filterPaintUnder100ms: Math.max(...filter.map((run) => run.paintMs)) < 100,
        syntheticScanUnder3s: synthetic !== null && synthetic.scan.scanMs <= 3_000,
        syntheticFilterUnder100ms: synthetic !== null && Math.max(...synthetic.filter.map((run) => run.ms)) < 100,
        syntheticFilterCountsMatch: synthetic !== null && synthetic.filter.every((run) => run.rows === run.expected),
        syntheticFilterPaintUnder100ms:
          synthetic !== null && Math.max(...synthetic.filter.map((run) => run.paintMs)) < 100,
        scanDiscardsCancelled: synthetic !== null && synthetic.cancel.discarded > 0,
        uiBlockUnder100ms: synthetic !== null && synthetic.uiBlock.maxGap < 100,
      },
    }
  } finally {
    rmSync(dataDir, { recursive: true, force: true })
  }
}

const countFiles = (root) =>
  Number(execFileSync('find', [root, '-type', 'f']).toString().trim().split('\n').filter(Boolean).length)

const appPids = () => {
  const result = spawnSync('pgrep', ['-f', `${executablePath}|Harnspace Helper`], { encoding: 'utf8' })
  return result.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

const socketsOf = (pids) => {
  if (pids.length === 0) return []
  const result = spawnSync('lsof', ['-nP', '-a', ...pids.flatMap((pid) => ['-p', pid]), '-i'], { encoding: 'utf8' })
  return result.stdout
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

const partOffline = async () => {
  const dataDir = freshDataDir('offline')
  const options = { dataDir }
  const observed = new Set()
  const started = performance.now()
  let pidSamples = 0
  let routesVisited = 0
  const poller = setInterval(() => {
    const pids = appPids()
    if (pids.length > 0) pidSamples += 1
    for (const line of socketsOf(pids)) observed.add(line)
  }, 100)
  try {
    const app = await launch(options)
    try {
      const page = await app.firstWindow()
      await waitForSetupOrDashboard(page)
      await completeSetupBySkip(page)
      await waitForDashboard(page)

      // A full session: every shipped route, a theme change, a rescan and
      // diagnostics, because each is a place a remote asset could hide.
      for (const route of [
        '/dashboard',
        '/skills',
        '/plugins',
        '/mcp',
        '/agents',
        '/settings/general',
        '/settings/agents',
        '/settings/backups',
        '/settings/about',
      ]) {
        await visit(page, route)
        routesVisited += 1
        await page.waitForTimeout(150)
      }

      await visit(page, '/settings/general')
      await page.getByTestId('settings-theme').getByRole('radio', { name: 'Dark' }).click()
      const rescan = await page
        .getByTestId('settings-rescan')
        .click()
        .then(() => 'clicked')
        .catch(() => 'unavailable')
      await page.waitForTimeout(1_000)

      await visit(page, '/settings/about')
      await page.getByTestId('about-copy-diagnostics').click()
      await page.waitForTimeout(300)

      const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name))
      const remoteResources = resources.filter((name) => /^(https?:|wss?:)/.test(name))
      const scriptSources = await page.evaluate(() =>
        Array.from(document.querySelectorAll('script[src]')).map((script) => script.src),
      )
      const remoteScriptSources = scriptSources.filter((source) => /^(https?:)/.test(source))
      report.parts.offline = {
        sessionMs: round(performance.now() - started),
        rescan,
        pidSamples,
        routesVisited,
        sockets: [...observed],
        remoteResources,
        remoteScriptSources,
        criteria: {
          noOutboundSocket:
            pidSamples > 0 && [...observed].every((line) => /127\.0\.0\.1|\[::1\]|localhost/.test(line)),
          noRemoteResource: remoteResources.length === 0,
          noRemoteScriptSource: remoteScriptSources.length === 0,
        },
      }
    } finally {
      await closeApp(app)
    }
  } finally {
    clearInterval(poller)
    rmSync(dataDir, { recursive: true, force: true })
  }
}

const focusSnapshot = (page) =>
  page.evaluate(() => {
    const active = document.activeElement
    if (active === null) return null
    return {
      tag: active.tagName.toLowerCase(),
      testId: active.getAttribute('data-testid'),
      role: active.getAttribute('role'),
      section: active.getAttribute('data-section'),
      name: (active.getAttribute('aria-label') ?? active.textContent ?? '').trim().slice(0, 60),
      href: active.getAttribute('href'),
    }
  })

const tabThrough = async (page, count) => {
  const seen = []
  for (let index = 0; index < count; index += 1) {
    await page.keyboard.press('Tab')
    seen.push(await focusSnapshot(page))
  }
  return seen
}

const SECTION_ORDER = ['dashboard', 'skills', 'plugins', 'mcp', 'agents', 'settings']

const partKeyboard = async () => {
  const dataDir = freshDataDir('keyboard')
  const options = { dataDir }
  try {
    const app = await launch(options)
    try {
      const page = await app.firstWindow()
      await waitForSetupOrDashboard(page)
      const setupFocus = await tabThrough(page, 12)
      const setupSkipReached = setupFocus.some((entry) => entry?.testId === 'setup-skip')
      await completeSetupBySkip(page)
      await waitForDashboard(page)

      const dashboardTabs = await tabThrough(page, 20)
      const dashboardLinks = dashboardTabs
        .filter((entry) => entry?.tag === 'a' && entry?.testId !== 'app-sidebar-link')
        .map((entry) => entry.href)
      const sidebarSections = dashboardTabs
        .filter((entry) => entry?.testId === 'app-sidebar-link')
        .map((entry) => entry?.section)
        .slice(0, SECTION_ORDER.length)

      // Activate Settings with the keyboard alone, from the column.
      await page.locator('[data-testid="app-sidebar-link"][data-section="settings"]').focus()
      await page.keyboard.press('Enter')
      await page.waitForURL('**/settings/general')

      await page.evaluate(() => document.querySelector('[data-testid="settings-nav-link"]')?.focus())
      const settingsTabs = await tabThrough(page, 30)

      // Change the theme with the keyboard alone: focus a radio, Space chooses it.
      await page.getByTestId('settings-theme').getByRole('radio', { name: 'Dark' }).focus()
      await page.keyboard.press('Space')
      await page.waitForTimeout(150)
      const themeAfterSpace = await page.evaluate(() => document.documentElement.dataset.theme)
      await page.getByTestId('settings-theme').getByRole('radio', { name: 'System' }).focus()
      await page.keyboard.press('Space')
      await page.waitForTimeout(150)
      const themeRestored = (await readAppState(page)).data?.settings?.theme ?? null
      const themeKeyboard = { afterSpace: themeAfterSpace, restored: themeRestored }

      // Skills: the column is the entry point that was missing, so it is used
      // rather than a direct visit.
      const skillLinks = await page.evaluate(() =>
        Array.from(document.querySelectorAll('a[href*="/skills"]')).map((link) => link.getAttribute('href')),
      )

      await page.locator('[data-testid="app-sidebar-link"][data-section="skills"]').focus()
      await page.keyboard.press('Enter')
      await page.waitForURL('**/skills')
      const skillsOpened = await page
        .waitForSelector('[data-testid="skills-filter"]', { timeout: 5000 })
        .then(() => true)
        .catch(() => false)
      const skillsTabs = await tabThrough(page, 15)

      // ⌘F, arrow selection, Enter and Esc are the documented model.
      await page.keyboard.press('Meta+f')
      const filterFocused = await focusSnapshot(page)
      await page.keyboard.press('Escape')

      // The install popover and the row menu are the two overlays a keyboard
      // has to be able to open and leave.
      await page.getByTestId('skills-install').focus()
      await page.keyboard.press('Enter')
      const installMenuOpen = (await page.getByTestId('install-targets').count()) > 0
      await page.keyboard.press('Tab')
      const installMenuFocus = await focusSnapshot(page)
      await page.keyboard.press('Escape')
      const installMenuClosed = (await page.getByTestId('install-targets').count()) === 0

      await page.evaluate(() => document.querySelector('[data-testid="skills-list"]')?.focus())
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(100)
      const afterArrow = await page.evaluate(() => location.pathname)
      await page.keyboard.press('Enter')
      const afterEnter = await focusSnapshot(page)

      const actions = page.getByTestId('installation-actions').first()
      const detailActions = await actions.count()
      let detailMenu = null
      if (detailActions > 0) {
        await actions.focus()
        await page.keyboard.press('Enter')
        const menuOpen = (await page.getByTestId('installation-menu').count()) > 0
        const removeItems = await page.getByTestId('installation-remove').count()
        await page.keyboard.press('Escape')
        detailMenu = { menuOpen, removeItems, closed: (await page.getByTestId('installation-menu').count()) === 0 }
      }

      // MCP drill-down through a link, then Back.
      await page.locator('[data-testid="app-sidebar-link"][data-section="mcp"]').focus()
      await page.keyboard.press('Enter')
      await page.waitForURL('**/mcp')
      const mcpLinks = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-testid="mcp-name"]')).map((link) => link.getAttribute('href')),
      )
      const mcpRows = await page.getByTestId('mcp-row').count()

      report.parts.keyboard = {
        setupSkipReached,
        dashboardLinks,
        sidebarSections,
        skillsLinksAnywhere: skillLinks,
        skillsOpened,
        settingsTabs,
        themeControls: themeKeyboard,
        skillsTabs,
        filterFocused,
        installMenu: { open: installMenuOpen, focus: installMenuFocus, closed: installMenuClosed },
        arrowSelection: afterArrow,
        enterMovesToDetail: afterEnter?.testId === 'skills-detail-pane',
        detailMenu,
        mcpLinks,
        mcpRows,
        criteria: {
          skipReachable: setupSkipReached,
          dashboardLinksReachable: dashboardLinks.length >= 4,
          sidebarReachable:
            sidebarSections.length === SECTION_ORDER.length &&
            sidebarSections.every((section, index) => section === SECTION_ORDER[index]),
          settingsReachable: settingsTabs.some((entry) => entry?.href === '/settings/backups'),
          themeKeyboard: themeAfterSpace === 'dark' && themeRestored === 'system',
          skillsReachable: skillLinks.includes('/skills') && skillsOpened,
          skillsKeyboardModel: filterFocused?.testId === 'skills-filter' && afterEnter?.testId === 'skills-detail-pane',
          installMenuKeyboard: installMenuOpen && installMenuClosed,
          detailMenuKeyboard: detailMenu === null || (detailMenu.menuOpen && detailMenu.closed),
          mcpDrillDownReachable: mcpLinks.length > 0,
        },
      }
    } finally {
      await closeApp(app)
    }
  } finally {
    rmSync(dataDir, { recursive: true, force: true })
  }
}

const NO_AGENT_SECTIONS = [
  ['/skills', 'skills-no-agents'],
  ['/plugins', 'plugins-no-agents'],
  ['/mcp', 'mcp-no-agents'],
  ['/settings/backups', 'backups-empty'],
]

const EMPTY_INVENTORY_SECTIONS = [
  ['/skills', 'skills-empty'],
  ['/plugins', 'plugins-empty-list'],
  ['/mcp', 'mcp-empty'],
  ['/settings/backups', 'backups-empty'],
]

const partStates = async () => {
  const noAgentHome = buildNoAgentHome()
  const noAgentDataDir = freshDataDir('states-no-agents')
  const emptyInventoryHome = buildEmptyInventoryHome()
  const emptyInventoryDataDir = freshDataDir('states-empty-inventory')
  const broken = buildBrokenHome()
  const brokenDataDir = freshDataDir('states-broken')
  try {
    // A zero-agent machine has no counts to read and no agent to select: Setup
    // says so, and each section shows its documented "no agents selected" state.
    const noAgents = await withWindow({ dataDir: noAgentDataDir, home: noAgentHome }, async (page) => {
      const seen = {}
      const firstRun = await waitForSetupOrDashboard(page)
      if (firstRun) {
        await page.getByTestId('setup-next').click()
        await page.waitForSelector('[data-testid="setup-step-agents"]')
      }
      seen.setup = {
        firstRun,
        noAgents: (await page.getByTestId('setup-no-agents').count()) > 0,
        text: ((await page.getByTestId('setup-no-agents').textContent()) ?? '').trim(),
      }
      await completeSetupBySkip(page)
      // A zero-agent machine has no counts to read, so the Dashboard names that
      // absence with an em dash rather than asserting a zero it never observed.
      await page.waitForSelector('[data-testid="dashboard"]', { timeout: 30_000 })
      seen.dashboard = {
        notice: (await page.getByTestId('dashboard-notice').textContent()) ?? null,
        counts: await page.getByTestId('dashboard-count-skill').textContent(),
        agentsAvailable: await page.getByTestId('dashboard-agents-available').textContent(),
        attention: (await page.getByTestId('attention-empty').count()) > 0 ? 'empty' : 'other',
      }
      Object.assign(seen, await sectionsOf(page, NO_AGENT_SECTIONS))
      await visit(page, '/agents')
      seen.agents = {
        rows: await page.getByTestId('agent-row').count(),
        availability: await page.getByTestId('agent-availability').allTextContents(),
        zeroExplained: (await page.getByTestId('agents-zero').count()) > 0,
      }
      return seen
    })

    // One available agent, no resources: the sections reach their own empty
    // state ("Nothing was found"), which is a different absence from "no agents
    // selected" above and is documented as such.
    const emptyInventory = await withWindow(
      { dataDir: emptyInventoryDataDir, home: emptyInventoryHome },
      async (page) => {
        const seen = {}
        await waitForSetupOrDashboard(page)
        await completeSetupBySkip(page)
        await waitForDashboard(page)
        seen.dashboard = {
          counts: {
            skill: await page.getByTestId('dashboard-count-skill').textContent(),
            plugin: await page.getByTestId('dashboard-count-plugin').textContent(),
            mcp: await page.getByTestId('dashboard-count-mcp').textContent(),
          },
          notice: (await page.getByTestId('dashboard-notice').count())
            ? ((await page.getByTestId('dashboard-notice').textContent()) ?? null)
            : null,
        }
        Object.assign(seen, await sectionsOf(page, EMPTY_INVENTORY_SECTIONS))
        return seen
      },
    )

    // An unreadable skills directory: a per-agent error with Reveal, no dialog.
    for (const path of broken.unreadable) chmodSync(path, 0o000)
    const errorSeen = await withWindow({ dataDir: brokenDataDir, home: broken.home }, async (page) => {
      const seen = {}
      await waitForSetupOrDashboard(page)
      await completeSetupBySkip(page)
      await waitForDashboard(page)
      await visit(page, '/agents')
      seen.agents = {
        errorRows: await page.getByTestId('agent-kind-degraded').count(),
        errorText: await page.getByTestId('agent-kind-degraded').allTextContents(),
        reveal: await page.getByTestId('agent-kind-degraded-reveal').count(),
      }
      await visit(page, '/skills')
      seen.skills = {
        emptyOrError: (await page.getByTestId('skills-empty').count()) > 0,
        text: ((await page.getByTestId('skills-empty').textContent()) ?? '').trim().slice(0, 240),
        warnings: await page.getByTestId('skills-source-warning').count(),
      }
      await visit(page, '/plugins')
      seen.plugins = {
        rows: await page.getByTestId('plugin-row').count(),
        warnings: await page.getByTestId('plugins-source-warning').allTextContents(),
        reveal: await page.getByTestId('plugins-source-warning').getByRole('button').count(),
      }
      await visit(page, '/mcp')
      seen.mcp = {
        rows: await page.getByTestId('mcp-row').count(),
        unreadableColumns: await page.getByTestId('mcp-column-unreadable').count(),
        unknownCells: await page.getByTestId('mcp-cell-unknown').count(),
        warnings: await page
          .getByTestId('mcp-warning')
          .count()
          .catch(() => 0),
      }
      await visit(page, '/dashboard')
      seen.dashboard = {
        attentionRows: await page.getByTestId('attention-link').count(),
        attentionText: await page.getByTestId('dashboard-attention').textContent(),
        unreadable: ((await page.getByTestId('dashboard').textContent()) ?? '').includes('Unreadable'),
      }
      return seen
    })

    report.parts.states = {
      noAgents,
      emptyInventory,
      error: errorSeen,
      criteria: {
        dashboardNoAgentsSeen:
          noAgents.dashboard.counts?.trim() === '—' && /No agents are selected/i.test(noAgents.dashboard.notice ?? ''),
        dashboardEmptyInventoryZeroSeen:
          emptyInventory.dashboard.counts.skill?.trim() === '0' &&
          emptyInventory.dashboard.counts.plugin?.trim() === '0' &&
          emptyInventory.dashboard.counts.mcp?.trim() === '0',
        skillsNoAgentsSeen: noAgents['/skills'].seen,
        pluginsNoAgentsSeen: noAgents['/plugins'].seen,
        mcpNoAgentsSeen: noAgents['/mcp'].seen,
        skillsEmptySeen: emptyInventory['/skills'].seen,
        pluginsEmptySeen: emptyInventory['/plugins'].seen,
        mcpEmptySeen: emptyInventory['/mcp'].seen,
        backupsEmptySeen: emptyInventory['/settings/backups'].seen,
        agentsEmptySeen: noAgents.agents.rows === 5 && noAgents.agents.zeroExplained,
        setupNoAgentsSeen: noAgents.setup.noAgents,
        skillsErrorSeen: errorSeen.skills.emptyOrError && /incomplete/.test(errorSeen.skills.text),
        agentErrorSeen: errorSeen.agents.errorRows > 0 && errorSeen.agents.reveal > 0,
        pluginsErrorSeen: errorSeen.plugins.warnings.length > 0 && errorSeen.plugins.reveal > 0,
        mcpErrorSeen: errorSeen.mcp.unreadableColumns > 0 || errorSeen.mcp.unknownCells > 0,
        dashboardErrorSeen: errorSeen.dashboard.unreadable,
      },
    }
  } finally {
    for (const path of broken.unreadable) chmodSync(path, 0o700)
    for (const directory of [
      noAgentHome,
      noAgentDataDir,
      emptyInventoryHome,
      emptyInventoryDataDir,
      broken.home,
      brokenDataDir,
    ]) {
      rmSync(directory, { recursive: true, force: true })
    }
  }
}

const partIndex = async () => {
  const dataDir = freshDataDir('index')
  const options = { dataDir }
  try {
    await prepareDataDir(options)

    const before = await snapshotState(options)
    const resetMs = await resetIndexThroughSettings(options)
    const afterReset = await snapshotState(options)

    removeIndexFile(dataDir)
    const afterDeleteApp = await launch(options)
    let afterDelete = null
    let firstRunAgain = false
    try {
      const page = await afterDeleteApp.firstWindow()
      firstRunAgain = await waitForSetupOrDashboard(page)
      await completeSetupBySkip(page)
      await waitForDashboard(page)
      afterDelete = await snapshotStateOn(page)
    } finally {
      await closeApp(afterDeleteApp)
    }

    const installationKeys = (snapshot) => snapshot.installations.map((row) => installationKey(row))
    const withStatus = (snapshot) => snapshot.installations.map((row) => `${installationKey(row)}|${row.status}`)
    const managedCount = (snapshot) =>
      snapshot.installations.filter((row) => row.status === 'managed' || row.status === 'drifted').length

    report.parts.index = {
      before,
      afterReset,
      afterDelete,
      fileDeleteStartsFirstRun: firstRunAgain,
      resetMs: round(resetMs),
      managedBefore: managedCount(before),
      managedAfterReset: managedCount(afterReset),
      managedAfterDelete: managedCount(afterDelete),
      criteria: {
        resetKeepsInstallations:
          JSON.stringify(installationKeys(before)) === JSON.stringify(installationKeys(afterReset)),
        resetKeepsStatuses: JSON.stringify(withStatus(before)) === JSON.stringify(withStatus(afterReset)),
        resetKeepsSettings: JSON.stringify(before.settings) === JSON.stringify(afterReset.settings),
        deleteKeepsInstallations:
          JSON.stringify(installationKeys(before)) === JSON.stringify(installationKeys(afterDelete)),
      },
    }
  } finally {
    rmSync(dataDir, { recursive: true, force: true })
  }
}

const snapshotStateOn = async (page) => {
  const state = await readAppState(page)
  const installations = installationsOf(state.data)
  return {
    installations,
    scan:
      state.data?.scan === null ? null : { counts: state.data.scan.counts, completedAt: state.data.scan.completedAt },
    setupCompleted: state.data?.setupCompleted ?? null,
  }
}

const snapshotState = async (options) => withDashboard(options, async (page) => snapshotStateOn(page))

const resetIndexThroughSettings = async (options) => {
  const app = await launch(options)
  try {
    const page = await app.firstWindow()
    await completeSetupBySkip(page)
    await waitForDashboard(page)
    await visit(page, '/settings/general')
    const started = performance.now()
    await page.getByTestId('settings-reset').click()
    await page.getByTestId('settings-reset-confirm').click()
    await page.waitForFunction(
      () => document.querySelector('[data-testid="settings-reset-done"]') !== null,
      undefined,
      {
        timeout: 30_000,
      },
    )
    return performance.now() - started
  } finally {
    await closeApp(app)
  }
}

const parts = {
  perf: partPerf,
  offline: partOffline,
  keyboard: partKeyboard,
  states: partStates,
  index: partIndex,
}

const selected = part === 'all' ? Object.keys(parts) : [part]
mkdirSync(resolve('test-results', 'sweep'), { recursive: true })

let failed = false
for (const name of selected) {
  const run = parts[name]
  if (run === undefined) {
    console.error(`unknown part: ${name}`)
    process.exit(2)
  }
  log(`\n== ${name} ==`)
  await run()
  const criteria = report.parts[name]?.criteria ?? {}
  for (const [criterion, passed] of Object.entries(criteria)) {
    log(`  ${passed ? 'PASS' : 'MISS'} ${criterion}`)
    if (!passed) failed = true
  }
}

writeFileSync(outFile, `${JSON.stringify(report, null, 2)}\n`)
log(`\nreport: ${outFile}`)
if (failed) process.exitCode = 1
