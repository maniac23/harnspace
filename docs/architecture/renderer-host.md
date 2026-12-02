# The renderer host

How the Vue renderer is loaded: the scheme it is served from, the two origins it runs under, the window it runs in, the policy it runs under, the routes it exposes, and what the user sees when it does not load.

The choice of scheme and routing mode is [ADR-0002](../adr/0002-renderer-app-protocol.md); this document is normative for everything that hangs off it. Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md); the offline requirement that shapes the policy is in [`docs/product/scope.md`](../product/scope.md).

## Scope

Owned here: the scheme and its handler, the renderer origins, the window contract, the content security policy, the trusted-sender guard, the route table, startup ordering, the failure story, and the tests this document requires.

Owned elsewhere, and not restated:

| Concern                                                         | Owner                                                                                                                       |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| IPC channels, payloads, preload API, streaming progress         | [`ipc.md`](ipc.md)                                                                                                          |
| Persistence, ids used in routes, the setup-completed flag       | [`data.md`](data.md)                                                                                                        |
| Log sink, format, redaction, retention, Copy diagnostics        | [`diagnostics.md`](diagnostics.md)                                                                                          |
| Titlebar, vibrancy, traffic lights, scroll-edge fade, roles     | [`DESIGN.md`](../design/DESIGN.md), values in [`tokens.json`](../../src/tokens/tokens.json)                                 |
| What each screen contains, split-view composition, install flow | [`skills-ux.md`](../product/skills-ux.md), [`plugins-ux.md`](../product/plugins-ux.md), [`mcp-ux.md`](../product/mcp-ux.md) |
| Packaging, asar rules, version matrix                           | [`stack-verification.md`](../research/stack-verification.md)                                                                |
| Build sequence and when the tests below get written             | #13                                                                                                                         |
| Empty and error copy                                            | map's Not yet specified                                                                                                     |

## Terms

- **Renderer origin** — the web-platform origin of the loaded document: `app://harnspace` in production, the Vite dev server's origin in development. Used only in this document and in code comments. The domain's **Origin** ([`GLOSSARY.md`](../../GLOSSARY.md)) means where a resource came from and is not this.
- **Renderer host** — the scheme, its handler and the directory it serves: the thing that turns a URL into a file.
- **Trusted sender** — a main-frame IPC event whose renderer origin is on the allowlist and whose `webContents` belongs to a window Harnspace created.

## The scheme

The renderer is served from `app://harnspace/` in production, registered before `app` is ready and handled on the default session after it. One window, one session, no partition.

| Privilege             | Value | Why                                                                                                                                                           |
| --------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `standard`            | true  | Gives the scheme a tuple origin and RFC 3986 parsing, which is what makes `history.pushState`, relative URLs and the origin check real rather than decorative |
| `secure`              | true  | Treated as a secure context, so no mixed-content downgrade and no "not secure" branch in any API                                                              |
| `supportFetchAPI`     | true  | Module loading and dynamic imports must not break; `connect-src 'none'` keeps `fetch()` inert regardless                                                      |
| `codeCache`           | true  | V8 code cache for the hashed chunks, which is repeat-launch parse time for free                                                                               |
| `bypassCSP`           | false | The policy is the point                                                                                                                                       |
| `allowServiceWorkers` | false | Nothing registers one                                                                                                                                         |
| `corsEnabled`         | false | No CORS headers, no cross-origin consumer to serve                                                                                                            |
| `stream`              | false | No `<video>` or `<audio>`                                                                                                                                     |
| `allowExtensions`     | false | No Chrome extensions                                                                                                                                          |

Production loads `app://harnspace/<route>`; development loads `ELECTRON_RENDERER_URL` (electron-vite's `http://localhost:5173`) because HMR is worth more than origin parity. No attempt is made to proxy the dev server through `app://`: it would buy a single origin at the cost of a proxy in the startup path.

## The handler

Nine rules. The first seven decide what is served, the last two what is attached to it; failing any of the first seven is a 404 with an empty body.

1. GET and HEAD only. HEAD is answered by the GET path with the body dropped.
2. Host must be exactly `harnspace`.
3. `request.initiatorOrigin` must be absent (the browser loading the document) or equal to the renderer origin. Anything else is not our window talking.
4. Percent-decode the pathname, reject NUL, resolve it under the renderer output directory, and reject anything where `path.relative` escapes that directory.
5. If the resolved path is an existing file, serve it with a MIME type from its extension.
6. Otherwise, if the method is GET and the request's `Accept` includes `text/html`, serve `index.html` — the SPA fallback that lets `/skills/foo` be a route rather than a fetch for a file.
7. Otherwise 404. There is no directory listing, no Range support and no write method.
8. Every response carries `X-Content-Type-Options: nosniff`. HTML carries the Content-Security-Policy below. Nothing carries a CORS header.
9. Hashed files under `/assets/` are `Cache-Control: immutable`; the document is `no-store`. HTML is never cached, so a relaunch after an update cannot serve an old shell against new chunks.

Rule 5 checks for an **existing file**, not for a file extension. A rule that treats "has a dot" as "is an asset" would 404 a skill legitimately named `foo.bar`, and skill names are not ours to constrain. The fallback also means an unknown path reaches the router rather than the protocol layer, so a stale route is a NotFound screen instead of a broken load.

The handler reads its files through `net.fetch(pathToFileURL(…))`, which resolves inside `app.asar` the way the `file:` protocol does. That claim is load-bearing — a packaged app is the only place it can fail — so it is asserted by the smoke test at the end of this document rather than assumed here.

## The content security policy

One string, two delivery paths, no copy in the markup. Production gets the policy as a response header from the handler; development gets it from `session.defaultSession.webRequest.onHeadersReceived` for the dev origin only, with the two relaxations below. There is no `<meta http-equiv="Content-Security-Policy">`: a second copy on disk is a second policy that drifts, and this repo already refuses that shape for theme values.

```
# wrapped for reading; it ships as one line
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:;
font-src 'none'; connect-src 'none'; media-src 'none'; object-src 'none';
frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none';
frame-ancestors 'none'
```

| Directive                                                   | Reason                                                                                                                                                                                 |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default-src 'none'`                                        | Deny by default; every allowance below is a deliberate admission                                                                                                                       |
| `script-src 'self'`                                         | Bundled chunks only. No inline script, therefore `build.modulePreload.polyfill` is false — Chromium 156 supports `modulepreload` natively and Vite's polyfill is an inline script      |
| `style-src 'self'`                                          | Bundled CSS only. Vue writes styles through the CSSOM, so no `style` attribute is rendered and `'unsafe-inline'` is not needed                                                         |
| `img-src 'self' data:`                                      | Bundled images and Vite's small-asset data URIs. Icons are inline SVG components, not images                                                                                           |
| `font-src 'none'`                                           | System families only, per the visual language                                                                                                                                          |
| `connect-src 'none'`                                        | The renderer makes no outbound request: every piece of data arrives over IPC. The app's one outbound action is main handing the releases URL to the default browser, from the app menu |
| `media-src`, `object-src`, `frame-src`, `worker-src 'none'` | None of these surfaces exist in the app                                                                                                                                                |
| `base-uri 'none'`, `form-action 'none'`                     | No `<base>` and no form submission, so a would-be injection has nothing to redirect                                                                                                    |
| `frame-ancestors 'none'`                                    | Nothing embeds this document                                                                                                                                                           |

Two rules sit outside the string:

- **No `'unsafe-eval'`, ever.** It also means no runtime template compilation: every template is compiled by the SFC pipeline.
- **No `report-uri`.** An offline app has nowhere to send a report, so the policy is observed instead: the renderer listens for `securitypolicyviolation` and sends each one as a `csp-violation` record over `diagnostics:report` ([`ipc.md`](ipc.md)). The sink, format, redaction and retention are [`diagnostics.md`](diagnostics.md)'s; the obligation to report is this document's.

Development adds exactly two sources, for Vite and nothing else: `style-src 'unsafe-inline'` because the dev server injects CSS as `<style>` tags, and `connect-src ws://localhost:*` for the HMR socket. The dev policy is otherwise identical, so a violation in development is a violation in production.

## The window contract

One `BrowserWindow`. No child windows, no `<webview>`, no iframes, no `WebContentsView`.

| Setting                           | Value                         |
| --------------------------------- | ----------------------------- |
| `webPreferences.contextIsolation` | `true`                        |
| `webPreferences.sandbox`          | `true`                        |
| `webPreferences.nodeIntegration`  | `false`                       |
| `webPreferences.webSecurity`      | `true`                        |
| `webPreferences.devTools`         | `!app.isPackaged`             |
| `show`                            | `false` until `ready-to-show` |

- `setWindowOpenHandler` returns `{ action: 'deny' }` for every URL, and the renderer cannot open a browser. The app's one outbound action is the app menu's **Check for Updates…**, which hands the releases URL to the default browser through `shell.openExternal`; there is no in-app update check.
- `will-navigate` allows navigation only within the current renderer origin and cancels everything else, compared on the parsed URL's `origin`, not on a string prefix.
- `will-attach-webview` is cancelled outright, so the no-webview rule survives a future template mistake.
- Permission requests are all denied. There is no camera, microphone, notification or clipboard-read need.
- The scheme being `standard` means `localStorage`, `sessionStorage` and IndexedDB exist. They are **unused**: state lives in SQLite ([`data.md`](data.md)) and the theme in app metadata. No second, unaudited settings store is permitted.
- Chrome — `titleBarStyle: 'hiddenInset'`, traffic-light position, `vibrancy: 'sidebar'`, `backgroundColor`, `-electron-corner-smoothing` — belongs to [`DESIGN.md`](../design/DESIGN.md) — with the values in [`tokens.json`](../../src/tokens/tokens.json) — and is not restated here.

## The trusted-sender guard

One function, defined here, called first by every handler [`ipc.md`](ipc.md) defines. Preload does not perform its own check: main is authoritative, and a check on both sides would be two checks that can disagree.

```ts
type SenderCheck = { ok: true } | { ok: false; code: 'untrusted-sender' }

function assertTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent): SenderCheck
```

It passes only when all four hold:

1. `event.senderFrame` is not null — a frame that has gone away is not a sender.
2. `event.senderFrame === event.sender.mainFrame` — no subframe talks to main, even though none should exist.
3. `event.senderFrame.origin` is in the renderer-origin allowlist. The origin is checked, not the URL: `about:blank`, `blob:` and sandboxed documents have URLs that do not identify who controls them.
4. `event.sender.id` is registered as one of the windows Harnspace created.

A failure is logged (via [`diagnostics.md`](diagnostics.md)) and then handled quietly: an `ipcMain.handle` returns the typed rejection, an `ipcMain.on` message is dropped. The guard never throws and never terminates anything — a bug in a channel must not take the app down with it.

The allowlist is one value: the production origin when `app.isPackaged`, and the dev origin plus the production origin when not. **Production ignores `ELECTRON_RENDERER_URL` entirely.** A dev convenience that survives packaging is a production backdoor.

## Routes

| Route                             | Screen                               | Notes                                                                                                                                         |
| --------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                               | —                                    | redirect to `/dashboard`                                                                                                                      |
| `/dashboard`                      | Dashboard                            | counts per kind, agent availability, attention list                                                                                           |
| `/skills`                         | Skills list                          | filter is in-memory, case-insensitive substring over name and description                                                                     |
| `/skills/:name`                   | Skill detail                         | `:name` is the percent-encoded **normalised name**; detail is a child of the section route so the list stays mounted                          |
| `/plugins`                        | Plugins list                         | flat list in agent registry order; search and agent facet are in-memory; the detail is a child so the list stays mounted                      |
| `/plugins/:agent/:name/:version?` | Plugin detail                        | `:agent` is the agent id, `:name` the percent-encoded normalised name, `:version` the manifest version; `?source=<sourceId>` names the source |
| `/mcp`                            | MCP servers                          | rows keyed by trimmed, case-insensitive name                                                                                                  |
| `/mcp/:name`                      | MCP drill-down                       | per-agent snippets, Copy as JSON                                                                                                              |
| `/agents`                         | Agents                               | availability, resolved paths, counts, Reveal in Finder                                                                                        |
| `/settings`                       | —                                    | redirect to `/settings/general`                                                                                                               |
| `/settings/general`               | Settings: theme, rescan, reset index |                                                                                                                                               |
| `/settings/backups`               | Settings: backups                    | restore and delete live here                                                                                                                  |
| `/settings/agents`                | Settings: agent selection            |                                                                                                                                               |
| `/settings/about`                 | Settings: version, Run setup again   |                                                                                                                                               |
| `/setup/:step`                    | Setup, steps 1–4                     | entered from main at launch, or from About with `?restart=1`                                                                                  |
| `/:pathMatch(.*)*`                | NotFound                             | renders; never redirects                                                                                                                      |

Rules that keep the table honest:

- **The implemented subset is one constant.** `src/renderer/src/routes.ts` holds the paths this build registers and the table's routes that no screen has shipped for yet, each with its issue. `router.ts` builds from the first list; a derived link may use the second only while that issue is open.
- **Params are human-readable.** A skill's identity is its normalised name, and an Installation is `(agent, source, path)`, so the detail query is `?agent=<agentId>&source=<sourceId>` — unique for one name, and readable in a log. No opaque id, and never a filesystem path: a path in a URL is an invitation to deep-link to something that has moved. A plugin is one bundle rather than a name across agents, so its route carries the agent, the normalised name and, when the cache holds more than one, the manifest version. When two rows share an agent and normalised name, `?source=<sourceId>` names the folder, making a same-name copy at another source addressable — including the Shadowed copy whose detail names the one that takes precedence. Unique links omit the query.
- **Names must round-trip.** Skill, MCP and plugin names may contain spaces, `%` or `/`. Each is tested against its param; if vue-router cannot carry a name, those routes switch to `?name=` rather than growing an id.
- **NotFound is a screen, not a redirect.** An unknown path lands on NotFound, which offers the way back to Dashboard. A skill name the last scan no longer contains stays in the Skills detail as the section's stale pane, because something _was_ open and the list is the evidence ([`skills-ux.md`](../product/skills-ux.md)). A redirect would erase the evidence that a link was stale.
- **Detail routes exist for addressability, not for history chrome.** There is no back/forward affordance in the UI; the window has no such buttons and the app menu carries no navigation. History mode buys reload, logs and the attention list's links, and nothing else.
- **Nothing is persisted.** No last-route restore, no route in app metadata, no OS-registered URL scheme. A relaunch starts where every launch starts.

## The navigation column

Every route whose record carries `meta.hasNavigation` renders the shared `AppSidebar` from `App.vue`: Dashboard, Skills, Plugins, MCP servers, Agents and Settings, including their detail and Settings child routes. Setup and NotFound do not — the first is a flow rather than a section, and the second is not a destination.

- **Six links, in that order, and no other navigation.** Each row is a real `<a>`, so Tab reaches the column before the screen's own content and Enter navigates. A section stays current for its children: `/skills/:name`, `/mcp/:name`, `/plugins/:agent/:name/:version?` and every Settings pane mark their parent with `aria-current="page"`.
- **The column uses no new value.** It is `size-sidebar-width` wide, a row is `size-row-sidebar`, and its top offset is `size-toolbar`, all from [`tokens.json`](../../src/tokens/tokens.json).
- **The column paints no background.** The window's vibrancy material shows through ([`DESIGN.md`](../design/DESIGN.md), Themes, window and glass); the content column paints `canvas`, and the per-screen header links remain content links rather than a second navigation.
- **The column sits outside `RouterView`,** so changing a skill selection or an MCP drill-down never remounts it.

## Startup ordering

Main decides the first URL, before the window is shown: read the setup-completed flag from app metadata, then load `app://harnspace/setup/1` or `app://harnspace/dashboard`.

Before any window, main also installs the application menu from the pure template in `src/main/menu.ts`. It replaces Electron's default menu — there is no View menu, so no Reload, Force Reload or Toggle Developer Tools — and its explicit Edit roles are what keep ⌘C, ⌘V and ⌘Z working.

This is deliberately not a router guard. An async guard would have to wait for an IPC round-trip before the first paint, which means a loading surface the visual language does not have and a flash of nothing where a hidden window used to be. The renderer guard handles only the two transitions it can see: Setup completing navigates to `/dashboard`, and About's Run setup again navigates to `/setup/1?restart=1`. Setup is re-runnable and never destructive, so the second transition needs no confirmation beyond the button that starts it.

## When the interface does not load

| Failure                    | Production                  | Development               |
| -------------------------- | --------------------------- | ------------------------- |
| Main-frame `did-fail-load` | load `error.html`           | Electron's own error page |
| `render-process-gone`      | log, then load `error.html` | log, then reload          |

`error.html` is one hand-written file in the renderer output, served over the same scheme under the same policy: no script, the failure's code, and `<a href="app://harnspace/">Retry</a>`. A link and not a button, because a link is a same-origin navigation the `will-navigate` rule already permits and a script-free page needs no CSP exception. Without it a crash leaves the last painted pixels on screen — a frozen interface that lies about the app's state, which is worse than an honest failure.

Failures _inside_ a screen — an unreadable source, a Broken Installation, a failed write — are those screens' business, not this document's.

## Consequences

- **The policy is edited in one place.** A new allowance changes the constant and the directive table together; the test below fails if they diverge.
- **`build.target` is pinned** to `chrome156` / `node24`. electron-vite 6 does not know Electron 45 and falls back to its oldest target, and this document depends on Chromium 156 behaviour: native `modulepreload`, `request.initiatorOrigin`, `frame.origin`.
- **`base` is `/`** in the renderer build, because the document is served from the scheme's root and the fallback serves that same `index.html` from any route.
- **The renderer cannot read the filesystem.** Everything it shows arrives over IPC; there is no `file://` privilege to leak through an injected `img` tag or stylesheet.
- **A future remote feature is a documented event.** An in-app update check (as opposed to handing the releases URL to the default browser), a git-URL install fetch or a remote icon would each need an entry in that CSP table. The allowlist is the record of what the app is allowed to reach, so it cannot change quietly.
- **A future OS deep link inherits this table.** Registering `harnspace://` later maps onto existing routes and changes no origin; that is why routes carry names rather than ids.

## Tests this document requires

Written when application code exists; #13 owns when.

1. **Policy match** — a unit test asserting the CSP string main ships equals the directive table in this document, so a loosened policy cannot pass review unseen.
2. **Param round-trip** — skill, MCP and plugin names containing `/`, `%` and spaces survive `/skills/:name`, `/mcp/:name` and `/plugins/:agent/:name/:version?`, or fail loudly enough that the `?name=` fallback is taken. When two plugin rows share an agent and normalised name, the link carries `?source=<sourceId>`, so both copies are addressable.
3. **Packaged load** — one Playwright `_electron` test that the built app reaches `/dashboard` from inside `app.asar` over `app://`. This is the only environment where rule 5's asar read and the scheme registration can be wrong.
4. **Derived links resolve** — every href the renderer's derive layer emits matches a path in this table or a pending entry in `src/renderer/src/routes.ts`. A dead link fails a test instead of waiting for a review opinion.
5. **Navigation column** — a mounted test asserts the six links, their order and the current section on every section route, and that Setup and NotFound render without it. The packaged boot suite proves Tab reaches the column and Enter opens each section.
6. **Violation report** — a synthetic `securitypolicyviolation` event yields exactly one `csp-violation` record over `diagnostics:report`, carrying the directive, blocked URI, source, line, column and disposition, and no page URL.
7. **Application menu** — a unit test on the pure template asserts App, Edit and Window only, no `reload`, `forceReload` or `toggleDevTools`, the Edit roles, and that About and Check for Updates reach the injected handlers, with `openExternal` receiving the releases URL.
