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
const DASHBOARD_URL = 'app://agent-hub/dashboard'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  if (!existsSync(executablePath)) {
    throw new Error(`No packaged app at ${executablePath}. Run \`pnpm test:e2e\`, which builds first.`)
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

test('delivers the policy as a response header on the document that painted', async () => {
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

test('renders one NotFound screen for a path with no route, and never redirects', async () => {
  const requested = 'app://agent-hub/no-such-route'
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

  await expect(page.getByRole('heading', { name: 'Agent Hub did not load' })).toBeVisible()
  await expect(page.locator('a', { hasText: 'Retry' })).toHaveAttribute('href', 'app://agent-hub/')
  await expect(page.locator('script')).toHaveCount(0)
  await expect(page.locator('code')).toHaveText('404')
})
