/**
 * The one content security policy. Shipped as a response header by the `app://`
 * handler in production and by `onHeadersReceived` for the Vite origin in
 * development; there is deliberately no `<meta http-equiv>` copy on disk.
 *
 * The directive table in `docs/architecture/renderer-host.md` is the normative
 * statement of this string, and `test/unit/csp.test.ts` fails if the two drift.
 * A new allowance is an edit to both, which is the point.
 *
 * `connect-src 'none'` is the machine-checkable form of "the app makes no
 * network request of its own": every piece of data arrives over IPC, and the
 * one outbound action is main handing the releases URL to the default browser.
 */
export const productionContentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'none'",
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

/**
 * Development differs by exactly two sources and nothing else: the dev server
 * injects CSS as `<style>` tags, and the HMR socket is a websocket. A violation
 * in development is therefore still a violation in production.
 */
export const developmentContentSecurityPolicy = productionContentSecurityPolicy
  .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
  .replace("connect-src 'none'", 'connect-src ws://localhost:*')
