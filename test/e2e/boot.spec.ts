import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

import { productionContentSecurityPolicy } from '../../src/main/csp'

/**
 * The one end-to-end seam. It launches the *packaged* app, not
 * `out/main/index.js`: only `app.isPackaged` takes the `app://` branch, and only
 * a packaged build proves that the handler can read its files out of `app.asar`.
 */
const appBundle = join('dist', `mac${process.arch === 'arm64' ? '-arm64' : ''}`, 'Agent Hub.app')
const executablePath = join(appBundle, 'Contents', 'MacOS', 'Agent Hub')

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  if (!existsSync(executablePath)) {
    throw new Error(`No packaged app at ${executablePath}. Run \`pnpm build:dir\` first.`)
  }

  app = await electron.launch({ executablePath })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
})

test.afterAll(async () => {
  await app?.close()
})

test('boots the first route from the app scheme', async () => {
  expect(await app.evaluate(({ app: electronApp }) => electronApp.isPackaged)).toBe(true)
  expect(page.url().startsWith('app://agent-hub/')).toBe(true)
  await expect(page.getByTestId('dashboard')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
})

test('delivers the policy as a response header on the document', async () => {
  const headers = await app.evaluate(async ({ net }) => {
    // `net.fetch` sends no `Accept`, so the document is asked for explicitly —
    // without it the SPA fallback correctly declines and the answer is a 404.
    const response = await net.fetch('app://agent-hub/dashboard', {
      headers: { accept: 'text/html' },
    })
    return Object.fromEntries(response.headers.entries())
  })

  expect(headers['content-security-policy']).toBe(productionContentSecurityPolicy)
  expect(headers['content-security-policy']).toContain("connect-src 'none'")
  expect(headers['content-security-policy']).not.toContain('unsafe-inline')
  expect(headers['x-content-type-options']).toBe('nosniff')
  expect(headers['cache-control']).toBe('no-store')
})

test('renders one NotFound screen for a path with no route, and never redirects', async () => {
  const requested = 'app://agent-hub/no-such-route'
  await app.evaluate(async ({ BrowserWindow }, url) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL(url)
  }, requested)

  await expect(page.getByTestId('not-found')).toBeVisible()
  expect(page.url()).toBe(requested)
})

test('loads the script-free error page when the request cannot be resolved', async () => {
  // A main-frame load nothing can resolve: a 404 from the scheme is a rendered
  // empty document, not a load failure, so the failure path is forced with a
  // path on the local filesystem that cannot exist — no network involved. Every
  // main-frame failure reaches the same handler, which is what is under test.
  await app.evaluate(async ({ BrowserWindow }) => {
    try {
      await BrowserWindow.getAllWindows()[0]?.loadURL('file:///agent-hub-unresolvable')
    } catch {
      // Expected: the load fails, and the failure handler takes over.
    }
  })

  await expect(page.getByRole('heading', { name: 'Agent Hub did not load' })).toBeVisible()
  await expect(page.locator('a', { hasText: 'Retry' })).toHaveAttribute('href', 'app://agent-hub/')
  await expect(page.locator('script')).toHaveCount(0)
})
