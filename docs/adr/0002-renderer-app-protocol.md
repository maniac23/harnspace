# Serve the renderer from a custom `app://` protocol

Status: accepted

`createWebHistory()` does not work under `file://`, because `file` is not a standard scheme. The renderer is therefore served from `app://agent-hub`, registered `standard` and `secure` and handled by `protocol.handle` with `index.html` as the fallback for unknown paths, which lets the app keep `createWebHistory()` and its real paths. `file://` was rejected rather than worked around: it gives the renderer read access to every file on the machine — an injected `img` or stylesheet becomes a file read — and Electron cannot deliver a Content-Security-Policy header for it, which would leave the offline policy as a meta tag that no response enforces. The full host contract is in [`docs/architecture/renderer-host.md`](../architecture/renderer-host.md).

## Considered options

- **Hash history on `file://`.** No protocol code, invisible URLs. Rejected: the `file://` privilege and the missing header are permanent, for a saving of roughly forty lines.
- **Hash history on `app://`.** Keeps the scheme and the policy but gives up paths: every route becomes a fragment, and the SPA fallback rule disappears because only `/` is ever requested. Not wrong, just strictly less for no further saving once the scheme exists.
- **`createMemoryHistory()` and no URL.** No protocol handler and no fallback are needed at all. Rejected because a reload resets navigation, nothing is addressable — the Dashboard's attention rows could not link to a skill — and the initial navigation must be pushed by hand anyway.
- **`protocol.registerSource` instead of `protocol.handle`.** Simpler and off the main thread, but experimental in Electron 45, 404s on missing files, and has no SPA fallback. Usable only if the app gives up path routes, which it does not.

## Consequences

- The renderer has a real origin, `app://agent-hub`, so IPC can be validated by `frame.origin` and navigation can be restricted by origin comparison rather than string prefix.
- Production and development have different origins — the Vite dev server keeps HMR — so the allowlist and the policy have exactly two branches, and production ignores `ELECTRON_RENDERER_URL`.
- The protocol handler is now security-relevant code: it decides what the renderer can read, and it is guarded by an existence check, a directory-escape check, an initiator check and a method allowlist.
- The Vite build must disable the inline `modulePreload` polyfill and pin `build.target` to Chromium 156, because `script-src 'self'` admits no inline script.
- Anything that later needs a browser — a documentation link, a marketplace, an update check — reaches it through `shell.openExternal` or not at all, since the window denies navigation and window creation outright.
