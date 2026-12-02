import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

import tokens from '../../src/tokens/tokens.json'
import { productionContentSecurityPolicy } from '../../src/main/csp'
import type { Theme } from '../../src/shared/ipc/state'

/**
 * The one end-to-end seam. It launches the *packaged* app, not
 * `out/main/index.js`: only `app.isPackaged` takes the `app://` branch, and only
 * a packaged build proves that the handler can read its files out of `app.asar`.
 */
const appBundle = join('dist', `mac${process.arch === 'arm64' ? '-arm64' : ''}`, 'Harnspace.app')
const executablePath = join(appBundle, 'Contents', 'MacOS', 'Harnspace')
const ORIGIN = 'app://harnspace'
const DASHBOARD_URL = `${ORIGIN}/dashboard`
const SKILLS_URL = `${ORIGIN}/skills`
const SETTINGS_URL = `${ORIGIN}/settings/general`
// The rail's width is the token's, so a deliberate change to it updates this
// test instead of failing it. The token file is the single source of truth.
const tokenSizes = tokens.size

let app: ElectronApplication
let page: Page
const dataDir = mkdtempSync(join(tmpdir(), 'harnspace-e2e-'))
// The packaged app must not read the developer's agent directories either.
const homeRoot = mkdtempSync(join(tmpdir(), 'harnspace-e2e-home-'))
const launchOptions = {
  executablePath,
  env: { ...(process.env as Record<string, string>), HARNSPACE_DATA_DIR: dataDir, HARNSPACE_HOME: homeRoot },
}

const launchApp = async (): Promise<void> => {
  app = await electron.launch(launchOptions)
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
}

const setTheme = (theme: Theme): Promise<unknown> =>
  page.evaluate(async (value) => {
    const api = (globalThis as unknown as { harnspace: { settings: { set(patch: unknown): Promise<unknown> } } })
      .harnspace
    return api.settings.set({ theme: value })
  }, theme)

const nativeThemeSource = (): Promise<string> => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)

/** A `#RRGGBB` token as Chromium reports it, so an assertion compares colours. */
const rgb = (hex: string): string => {
  const value = hex.replace('#', '')
  return `rgb(${parseInt(value.slice(0, 2), 16)}, ${parseInt(value.slice(2, 4), 16)}, ${parseInt(value.slice(4, 6), 16)})`
}

/** A shipped asset the bundle must carry and that must not be a zero-byte stub. */
const expectNonEmpty = (path: string): void => {
  expect(existsSync(path)).toBe(true)
  expect(statSync(path).size).toBeGreaterThan(0)
}

const logRecords = (): { event: string; session: string }[] =>
  readFileSync(join(dataDir, 'logs', 'main.log'), 'utf8')
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as { event: string; session: string })

const indexFiles = (): { name: string; size: number; modified: number }[] =>
  readdirSync(dataDir)
    .filter((name) => name.startsWith('index'))
    .sort()
    .map((name) => ({
      name,
      size: statSync(join(dataDir, name)).size,
      modified: statSync(join(dataDir, name)).mtimeMs,
    }))

test.beforeAll(async () => {
  if (!existsSync(executablePath)) {
    throw new Error(`No packaged app at ${executablePath}. Run \`pnpm test:e2e\`, which builds first.`)
  }

  // The fixture home the packaged app scans: one skill and one plugin, so the
  // first paint can prove a row came from main rather than from a per-row call.
  const skill = join(homeRoot, '.claude', 'skills', 'deploy')
  mkdirSync(skill, { recursive: true })
  writeFileSync(join(skill, 'SKILL.md'), '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')

  const plugin = join(homeRoot, '.claude', 'plugins', 'build-tools', '.claude-plugin')
  mkdirSync(plugin, { recursive: true })
  writeFileSync(
    join(plugin, 'plugin.json'),
    JSON.stringify({ name: 'build-tools', version: '1.2.0', description: 'Lint and bundle a release.' }),
  )

  // One MCP entry with a literal secret, so the drill-down proves main masked
  // it before the value ever crossed the bridge.
  writeFileSync(
    join(homeRoot, '.claude.json'),
    JSON.stringify({
      mcpServers: {
        github: {
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-github'],
          env: { GITHUB_TOKEN: 'literal-e2e-secret' },
        },
      },
    }),
  )

  await launchApp()
})

test.afterAll(async () => {
  await app?.close()
  rmSync(dataDir, { recursive: true, force: true })
  rmSync(homeRoot, { recursive: true, force: true })
})

test('boots Setup on a first run from the app scheme', async () => {
  expect(await app.evaluate(({ app: electronApp }) => electronApp.isPackaged)).toBe(true)
  expect(page.url().startsWith('app://harnspace/')).toBe(true)
  expect(page.url()).toBe('app://harnspace/setup/1')
  await expect(page.getByTestId('setup')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What Harnspace reads' })).toBeVisible()
  await expect(page.getByTestId('setup-agent')).toHaveCount(5)

  const claude = page.locator('[data-agent-id="claude-code"]')
  await expect(claude.getByTestId('setup-agent-name')).toHaveText('Claude Code')
  await expect(claude.getByTestId('setup-agent-path').first()).toContainText('~/.claude/skills')
  await expect(claude.getByTestId('setup-agent-availability')).toHaveText('Available')
  await expect(page.locator('[data-agent-id="copilot-vscode"]').getByTestId('setup-agent-availability')).toHaveText(
    'Not available',
  )
  await expect(page.getByTestId('setup-log-disclosure')).toContainText('~/Library/Logs/Harnspace')

  // Disclosure comes first: the availability above is a live directory probe,
  // not a scan result, and no agent has read a file yet.
  expect(logRecords().filter((record) => record.event === 'scan-start')).toEqual([])
})

test('Skip lands on the same scanned Dashboard as finishing', async () => {
  await page.getByTestId('setup-next').click()
  await expect(page.getByTestId('setup-step-agents')).toBeVisible()

  const toggle = (agentId: string): ReturnType<typeof page.locator> =>
    page.locator(`[data-agent-id="${agentId}"] [data-testid="setup-agent-toggle"]`)
  await expect(toggle('claude-code')).toBeChecked()
  for (const agentId of ['codex', 'opencode', 'cursor', 'copilot-vscode']) {
    await expect(toggle(agentId)).not.toBeChecked()
    await expect(toggle(agentId)).toBeDisabled()
  }

  await page.getByTestId('setup-skip').click()

  await expect(page.getByTestId('dashboard')).toBeVisible()
  expect(page.url()).toBe(DASHBOARD_URL)
  await expect.poll(() => logRecords().filter((record) => record.event === 'scan-complete')).toHaveLength(1)
  expect(logRecords().filter((record) => record.event === 'scan-start')).toHaveLength(1)
})

interface DashboardFirstPaint {
  readonly skill: string | null
  readonly plugin: string | null
  readonly mcp: string | null
  readonly agents: string | null
  readonly placeholder: boolean
}

type DashboardFirstPaintScope = { __dashboardFirstPaint?: Promise<DashboardFirstPaint> }

/**
 * The Dashboard's DOM the first time it exists in the document, read on a
 * fresh load.
 *
 * The previous test has already painted the Dashboard, so only a reload gives
 * a first paint to observe. Vue mounts in one task, after `store.start()` has
 * resolved, so the counts the Dashboard renders are already in the tree the
 * first paint will draw. This reads that commit at the observer's microtask
 * checkpoint, before the browser paints it and before any later state push can
 * run, and settles once. Reading earlier than the paint is stricter, and
 * awaiting it retries nothing: a count that arrives in a push afterwards can
 * never satisfy the assertion, which is the whole point.
 */
const readDashboardFirstPaint = async (): Promise<DashboardFirstPaint> => {
  await page.addInitScript(() => {
    const scope = globalThis as unknown as DashboardFirstPaintScope
    scope.__dashboardFirstPaint = new Promise((resolve) => {
      const text = (testId: string): string | null =>
        document.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? null
      const capture = (): boolean => {
        if (document.querySelector('[data-testid="dashboard"]') === null) return false
        resolve({
          skill: text('dashboard-count-skill'),
          plugin: text('dashboard-count-plugin'),
          mcp: text('dashboard-count-mcp'),
          agents: text('dashboard-agents-available'),
          // The copy is absent from `src/` today; it stays here so its return
          // would fail the first paint rather than pass silently.
          placeholder: (document.body.textContent ?? '').includes('Counts arrive with the first scan.'),
        })
        return true
      }
      if (capture()) return
      const observer = new MutationObserver(() => {
        if (capture()) observer.disconnect()
      })
      observer.observe(document, { childList: true, subtree: true })
    })
  })

  // A fresh document re-runs the pre-mount `app:state` read, which is the call
  // under test; the init script is in place before it starts.
  await app.evaluate(async ({ BrowserWindow }, url) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL(url)
  }, DASHBOARD_URL)

  return page.evaluate(() => (globalThis as unknown as Required<DashboardFirstPaintScope>).__dashboardFirstPaint)
}

test('the first paint already carries the scan and its counts from main', async () => {
  const firstPaint = await readDashboardFirstPaint()

  expect(firstPaint).toEqual({
    skill: '1',
    plugin: '1',
    mcp: '1',
    agents: '1',
    placeholder: false,
  })
})

test('the navigation column reaches every section with Tab and Enter', async () => {
  await app.evaluate(async ({ BrowserWindow }, url) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL(url)
  }, DASHBOARD_URL)
  await expect(page.getByTestId('dashboard')).toBeVisible()

  // Tab from the document reaches the column first, in its one order: the open
  // toggle, the palette search, then the six destinations.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const expectedFocus = ['Hide sidebar', 'Search', 'dashboard', 'skills', 'plugins', 'mcp', 'agents', 'settings']
  for (const expected of expectedFocus) {
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(
      () =>
        document.activeElement?.getAttribute('data-section') ??
        document.activeElement?.getAttribute('aria-label') ??
        null,
    )
    expect(focused).toBe(expected)
  }

  // Skills was the section with no entry point; it is now one Enter from the column.
  await page.locator('[data-testid="app-sidebar-link"][data-section="skills"]').focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(SKILLS_URL)
  await expect(page.getByTestId('skills')).toBeVisible()

  // The other five resolve to their section screens from the same column.
  for (const section of ['plugins', 'mcp', 'agents', 'settings', 'dashboard'] as const) {
    await page.locator(`[data-testid="app-sidebar-link"][data-section="${section}"]`).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId(section === 'settings' ? 'settings-general' : section)).toBeVisible()
  }
})

test('the navigation column collapses to the rail and restores from the page header', async () => {
  await app.evaluate(async ({ BrowserWindow }, url) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL(url)
  }, DASHBOARD_URL)
  await expect(page.getByTestId('dashboard')).toBeVisible()

  const sidebar = page.getByTestId('app-sidebar')
  await expect(sidebar).toHaveClass(/w-sidebar/)

  const sidebarWidth = async (): Promise<number> => Math.round((await sidebar.boundingBox())?.width ?? 0)

  await page.getByRole('button', { name: 'Hide sidebar' }).click()
  await expect(sidebar).toHaveClass(/w-rail/)
  await expect(sidebar).toHaveClass(/pt-rail-top/)
  // The width animates, so measure once the transition has settled. The rail
  // is the token's width, which leaves the lights' x68 edge a 20px gap.
  await expect.poll(sidebarWidth).toBe(tokenSizes.rail)

  const restore = page.getByRole('button', { name: 'Show sidebar' })
  await expect(restore).toBeVisible()
  await restore.click()

  await expect(sidebar).toHaveClass(/w-sidebar/)
  await expect.poll(sidebarWidth).toBe(tokenSizes.sidebar)
  await expect(page.getByRole('button', { name: 'Hide sidebar' })).toBeVisible()
})

test('the Skills screen restores the rail from its own list header', async () => {
  await app.evaluate(async ({ BrowserWindow }, url) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL(url)
  }, SKILLS_URL)
  await expect(page.getByTestId('skills')).toBeVisible()

  const sidebar = page.getByTestId('app-sidebar')
  await page.getByRole('button', { name: 'Hide sidebar' }).click()
  await expect(sidebar).toHaveClass(/w-rail/)

  const restore = page.getByTestId('skills-list').getByRole('button', { name: 'Show sidebar' })
  await expect(restore).toBeVisible()
  await restore.click()

  await expect(sidebar).toHaveClass(/w-sidebar/)
  await expect(restore).toHaveCount(0)

  // The keyboard equivalent works from this screen too, not just the button.
  await page.getByRole('button', { name: 'Hide sidebar' }).click()
  await expect(sidebar).toHaveClass(/w-rail/)
  await page.keyboard.press('Meta+Backslash')
  await expect(sidebar).toHaveClass(/w-sidebar/)
})

test('the Settings tab row is the rail’s one restore control', async () => {
  await app.evaluate(async ({ BrowserWindow }, url) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL(url)
  }, SETTINGS_URL)
  await expect(page.getByTestId('settings-general')).toBeVisible()

  const sidebar = page.getByTestId('app-sidebar')
  await page.getByRole('button', { name: 'Hide sidebar' }).click()
  await expect(sidebar).toHaveClass(/w-rail/)

  const restore = page.getByRole('navigation', { name: 'Settings' }).getByRole('button', { name: 'Show sidebar' })
  await expect(restore).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show sidebar' })).toHaveCount(1)
  await restore.click()

  await expect(sidebar).toHaveClass(/w-sidebar/)
  await expect(page.getByRole('button', { name: 'Show sidebar' })).toHaveCount(0)
})

test('exposes the bridge and nothing of Electron or Node', async () => {
  const globals = await page.evaluate(() => {
    const scope = globalThis as unknown as Record<string, unknown>
    return {
      harnspace: typeof scope.harnspace,
      ipcRenderer: typeof scope.ipcRenderer,
      process: typeof scope.process,
      require: typeof scope.require,
      isFrozen: Object.isFrozen(scope.harnspace),
    }
  })

  expect(globals).toEqual({
    harnspace: 'object',
    ipcRenderer: 'undefined',
    process: 'undefined',
    require: 'undefined',
    isFrozen: true,
  })
})

test('ships the generated app icon in the bundle', () => {
  const resources = join(appBundle, 'Contents', 'Resources')
  // The legacy .icns carries macOS 13–15 and the DMG; the catalog is macOS
  // 26's source for the light, dark and tinted variants.
  expectNonEmpty(join(resources, 'icon.icns'))
  const catalog = join(resources, 'Assets.car')
  expectNonEmpty(catalog)

  const infoPlist = join(appBundle, 'Contents', 'Info.plist')
  const iconName = execFileSync('plutil', ['-extract', 'CFBundleIconName', 'raw', '-o', '-', infoPlist], {
    encoding: 'utf8',
  }).trim()
  expect(iconName).toBe('AppIcon')

  // A catalog that lost its appearance variants would still pass the checks
  // above, so read the three the Dock and Finder switch between.
  const entries = JSON.parse(execFileSync('assetutil', ['--info', catalog], { encoding: 'utf8' })) as {
    Appearance?: string
    AssetType?: string
    Name?: string
  }[]
  const appearances = entries
    .filter((entry) => entry.Name === 'AppIcon' && entry.AssetType === 'IconImageStack')
    .map((entry) => entry.Appearance)
    .sort()
  expect(appearances).toEqual(['ISAppearanceTintable', 'NSAppearanceNameAqua', 'NSAppearanceNameDarkAqua'])
})

test('creates the index and the session marker before the first window', () => {
  expect(existsSync(join(dataDir, 'index.sqlite'))).toBe(true)

  const logFile = join(dataDir, 'logs', 'main.log')
  expect(statSync(logFile).mode & 0o777).toBe(0o600)

  const records = logRecords()
  expect(records.filter((record) => record.event === 'session-start')).toHaveLength(1)
  expect(records[0]).toMatchObject({ v: 1, level: 'info', event: 'session-start' })
})

test('delivers the policy as a response header on the document that painted', async () => {
  // The reload below re-requests whatever the window holds, so land on the
  // document under test rather than on whichever route an earlier test left.
  await app.evaluate(async ({ BrowserWindow }, url) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL(url)
  }, DASHBOARD_URL)
  await expect(page.getByTestId('dashboard')).toBeVisible()

  // Observed on the wire rather than re-requested: the response under test is
  // the one the window actually committed, not one the test invented.
  const captured = app.evaluate(({ session }, documentUrl) => {
    return new Promise<Record<string, string[]>>((resolve) => {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({ responseHeaders: details.responseHeaders })
        if (details.url === documentUrl) resolve(details.responseHeaders ?? {})
      })
    })
  }, DASHBOARD_URL)

  await page.reload()
  const responseHeaders = await captured
  await app.evaluate(({ session }) => {
    session.defaultSession.webRequest.onHeadersReceived(null)
  })

  const headers = new Map(
    Object.entries(responseHeaders).map(([name, value]) => [name.toLowerCase(), value.join(', ')]),
  )

  expect(headers.get('content-security-policy')).toBe(productionContentSecurityPolicy)
  expect(headers.get('content-security-policy')).toContain("connect-src 'none'")
  expect(headers.get('content-security-policy')).not.toContain('unsafe-inline')
  expect(headers.get('x-content-type-options')).toBe('nosniff')
  expect(headers.get('cache-control')).toBe('no-store')
  expect(headers.get('content-type')).toBe('text/html')
})

test('a setting written through the bridge survives a relaunch', async () => {
  const written = await page.evaluate(async () => {
    const api = (globalThis as unknown as { harnspace: { settings: { set(patch: unknown): Promise<unknown> } } })
      .harnspace
    return api.settings.set({ theme: 'dark' })
  })
  expect(written).toEqual({ ok: true, data: null })

  await app.close()
  await launchApp()

  // Applied from the settings store before the window exists, not after the
  // renderer has mounted.
  expect(await nativeThemeSource()).toBe('dark')

  const state = await page.evaluate(async () => {
    const api = (globalThis as unknown as { harnspace: { app: { state(): Promise<unknown> } } }).harnspace
    return api.app.state()
  })
  expect(state).toMatchObject({ ok: true, data: { settings: { theme: 'dark' } } })
})

test('a pushed state reaches the store, so the push and not the reply changes the theme', async () => {
  await setTheme('light')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  await setTheme('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('the saved theme drives native appearance, and System still follows macOS', async () => {
  await setTheme('light')
  await expect.poll(nativeThemeSource).toBe('light')
  await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors)).toBe(false)

  await setTheme('dark')
  await expect.poll(nativeThemeSource).toBe('dark')
  await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors)).toBe(true)

  await setTheme('system')
  await expect.poll(nativeThemeSource).toBe('system')
})

test('the window layer carries the sidebar tint while the content column stays opaque', async () => {
  await setTheme('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  const backgrounds = await page.evaluate(() => {
    const content = document.querySelector('.bg-canvas')
    if (content === null) throw new Error('the content column is not rendered')
    return {
      html: getComputedStyle(document.documentElement).backgroundColor,
      body: getComputedStyle(document.body).backgroundColor,
      content: getComputedStyle(content).backgroundColor,
    }
  })

  expect(backgrounds.html).toBe(tokens.color.dark['glass-sidebar'])
  expect(backgrounds.body).toBe('rgba(0, 0, 0, 0)')
  expect(backgrounds.content).toBe(rgb(tokens.color.dark.canvas))
})

test('the Skills list renders the scan’s rows from the pushed state', async () => {
  await app.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL('app://harnspace/skills')
  })

  await expect(page.getByTestId('skills-list')).toBeVisible()
  await expect(page.getByTestId('skill-row')).toHaveCount(1)
  await expect(page.getByTestId('skill-name')).toHaveText('deploy')
  await expect(page.getByTestId('skill-description')).toHaveText('Ship a release.')
  await expect(page.getByTestId('skill-status')).toHaveText('Detected')
})

test('the Skills route selects the detail and the filter leaves it mounted', async () => {
  await page.getByTestId('skill-row').click()

  await expect(page).toHaveURL('app://harnspace/skills/deploy')
  await expect(page.getByTestId('skill-detail')).toBeVisible()
  await expect(page.getByTestId('skill-detail-name')).toHaveText('deploy')
  await expect(page.getByTestId('skill-installation-count')).toHaveText('1 installation')
  await expect(page.getByTestId('skill-installed-in')).toHaveText('1 agent')
  await expect(page.getByTestId('installation')).toHaveCount(1)
  await expect(page.getByTestId('installation-path')).toHaveText('~/.claude/skills/deploy')

  await expect(page.getByTestId('skill-preview')).toContainText('# Deploy')
  await expect(page.getByTestId('skill-preview')).toContainText('Ship a release.')
  await page.locator('[data-preview="skill-md"]').click()
  await expect(page.getByTestId('skill-preview')).toContainText('name: deploy')
  await expect(page.getByTestId('skill-preview')).toContainText('description: Ship a release.')

  await page.getByTestId('skills-filter').fill('no-such-skill')
  await expect(page).toHaveURL('app://harnspace/skills/deploy')
  await expect(page.getByTestId('skill-detail')).toBeVisible()
  await expect(page.getByTestId('skills-no-match')).toBeVisible()
  await page.getByTestId('skills-clear-filter').click()
  await expect(page.getByTestId('skill-row')).toHaveCount(1)
})

test('the Agents screen renders every registry agent with paths, counts, availability and Reveal', async () => {
  await app.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL('app://harnspace/agents')
  })

  await expect(page.getByTestId('agents')).toBeVisible()
  await expect(page.getByTestId('agent-row')).toHaveCount(5)

  const claude = page.locator('[data-agent-id="claude-code"]')
  await expect(claude.getByTestId('agent-name')).toHaveText('Claude Code')
  await expect(claude.getByTestId('agent-availability')).toHaveText('Available')
  await expect(claude.getByTestId('agent-count-skill')).toHaveText('1')
  await expect(claude.getByTestId('agent-path').first()).toHaveText('~/.claude/skills')
  await expect(claude.getByTestId('agent-reveal').first()).toBeVisible()

  // Only Claude Code is available, so setup persisted only its selection.
  // Availability is still live, but an unselected agent reads as such first.
  const copilot = page.locator('[data-agent-id="copilot-vscode"]')
  await expect(copilot.getByTestId('agent-availability')).toHaveAttribute('data-availability', 'not-selected')
  await expect(copilot.getByTestId('agent-count-skill')).toHaveText('0')
})

test('the Plugins screen lists the bundle and opens its detail', async () => {
  await app.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL('app://harnspace/plugins')
  })

  await expect(page.getByTestId('plugins')).toBeVisible()
  await expect(page.getByTestId('plugins-list')).toBeVisible()
  await expect(page.getByTestId('plugin-row')).toHaveCount(1)

  const row = page.getByTestId('plugin-row')
  await expect(row.getByTestId('plugin-name')).toHaveText('build-tools')
  await expect(row).toContainText('1.2.0')
  await expect(row.getByTestId('plugin-description')).toHaveText('Lint and bundle a release.')
  await expect(row).toContainText('~/.claude/plugins/build-tools')
  await expect(row).toContainText('Nothing inside.')
  await expect(row.getByTestId('plugin-reveal')).toBeVisible()

  await row.getByTestId('plugin-row-link').click()

  await expect(page).toHaveURL('app://harnspace/plugins/claude-code/build-tools/1.2.0')
  await expect(page.getByTestId('plugin-detail-name')).toHaveText('build-tools')
  await expect(page.getByTestId('plugin-detail-description')).toHaveText('Lint and bundle a release.')
  await expect(page.getByTestId('plugin-detail-path')).toHaveText('~/.claude/plugins/build-tools')
  await expect(page.getByTestId('plugin-last-modified')).toBeVisible()
  await expect(page.getByTestId('plugins-detail-pane').getByTestId('plugin-contents-fallback')).toHaveText(
    'Nothing inside — no skills, commands, subagents, hooks or MCP servers.',
  )

  await expect(page.getByTestId('plugin-preview')).toContainText('# Build-tools')
  await expect(page.getByTestId('plugin-preview')).toContainText('Lint and bundle a release.')
  await page.locator('[data-preview="manifest"]').click()
  await expect(page.getByTestId('plugin-preview')).toContainText('"name": "build-tools"')
  await expect(page.getByTestId('plugin-preview')).toContainText('"version": "1.2.0"')

  await expect(page.getByRole('button', { name: /enable|disable|install|remove/i })).toHaveCount(0)
})

test('the MCP table and drill-down render masked entries from the pushed state', async () => {
  await app.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL('app://harnspace/mcp')
  })

  await expect(page.getByTestId('mcp')).toBeVisible()
  await expect(page.getByTestId('mcp-row')).toHaveCount(1)
  await expect(page.getByTestId('mcp-name')).toHaveText('github')
  await expect(page.locator('[data-mcp-key="github"] [data-agent="claude-code"]')).toContainText('stdio')

  await page.getByTestId('mcp-name').click()

  await expect(page).toHaveURL('app://harnspace/mcp/github')
  await expect(page.getByTestId('mcp-detail-name')).toHaveText('github')
  await expect(page.getByTestId('mcp-entry')).toHaveCount(1)
  await expect(page.getByTestId('mcp-snippet')).toContainText('"kind": "masked"')
  await expect(page.getByTestId('mcp-detail')).not.toContainText('literal-e2e-secret')
  await expect(page.getByRole('button', { name: 'Copy as JSON' })).toBeVisible()
})

test('About renders the running version and licence', async () => {
  await app.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL('app://harnspace/settings/about')
  })

  // The packaged app reports the manifest's version, and About reads the same
  // state field, so one value cannot drift from the other.
  const packageJson: unknown = JSON.parse(readFileSync('package.json', 'utf8'))
  if (
    typeof packageJson !== 'object' ||
    packageJson === null ||
    !('version' in packageJson) ||
    typeof packageJson.version !== 'string'
  ) {
    throw new Error('package.json has no string version')
  }
  const packagedVersion = await app.evaluate(({ app: electronApp }) => electronApp.getVersion())

  expect(packagedVersion).toBe(packageJson.version)
  await expect(page.getByTestId('about-version')).toHaveText(packagedVersion)
  await expect(page.getByTestId('about-licence')).toHaveText('MIT licence · © 2026 Mikhail Tukai')
})

test('About runs Setup again without touching the index', async () => {
  await app.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL('app://harnspace/settings/about')
  })
  const indexBefore = indexFiles()

  await expect(page.getByTestId('about')).toBeVisible()
  await page.getByTestId('about-run-setup').click()

  await expect(page).toHaveURL('app://harnspace/setup/1?restart=1')
  await expect(page.getByTestId('setup')).toBeVisible()

  await page.getByTestId('setup-skip').click()
  await expect(page.getByTestId('dashboard')).toBeVisible()
  expect(indexFiles()).toEqual(indexBefore)
})

test('About copies diagnostics from main with no secret in the snapshot', async () => {
  await app.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL('app://harnspace/settings/about')
  })

  await page.getByTestId('about-copy-diagnostics').click()
  await expect(page.getByTestId('about-copy-feedback')).toBeVisible()

  const snapshot = await app.evaluate(({ clipboard }) => clipboard.readText())
  expect(snapshot).toContain('Harnspace diagnostics')
  expect(snapshot).toContain('Log tail')
  expect(snapshot).toContain('Session: ses_')
  expect(snapshot).not.toContain('literal-e2e-secret')
})

test('a second instance exits without acquiring the lock or touching the index', async () => {
  const indexBefore = indexFiles()

  const child = spawn(executablePath, [], { env: launchOptions.env, stdio: 'ignore' })
  const exitCode = await new Promise<number | null>((resolve) => child.once('exit', resolve))

  expect(exitCode).toBe(0)
  await expect.poll(() => logRecords().filter((record) => record.event === 'second-instance')).toHaveLength(1)
  expect(indexFiles()).toEqual(indexBefore)
})

test('renders one NotFound screen for a path with no route, and never redirects', async () => {
  const requested = 'app://harnspace/no-such-route'
  await app.evaluate(async ({ BrowserWindow }, url) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL(url)
  }, requested)

  await expect(page.getByTestId('not-found')).toBeVisible()
  expect(page.url()).toBe(requested)
})

test('loads the script-free error page rather than a blank window for an unresolvable request', async () => {
  // A host the scheme does not answer on: the handler refuses with an empty
  // 404, which would otherwise paint nothing at all.
  await app.evaluate(async ({ BrowserWindow }) => {
    try {
      await BrowserWindow.getAllWindows()[0]?.loadURL('app://wrong-host/')
    } catch {
      // A refusal can surface either as a failed load or as a committed 404.
    }
  })

  await expect(page.getByRole('heading', { name: 'Harnspace did not load' })).toBeVisible()
  await expect(page.locator('a', { hasText: 'Retry' })).toHaveAttribute('href', 'app://harnspace/')
  await expect(page.locator('script')).toHaveCount(0)
  await expect(page.locator('code')).toHaveText('404')
})
