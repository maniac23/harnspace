# Put the app version in the app state, not behind a channel

Status: accepted

`AppState` carries `appVersion`, the string `app.getVersion()` returns, and it is pushed with everything else. `ipc.md`'s bridge has no version channel, and the renderer cannot read `package.json`: the only ways to show the version on the Dashboard and in Settings → About were a new channel or a field on the state the renderer already holds. The field was chosen because the version is a constant of the running build — it cannot change between pushes — and because the state is the renderer's single read model. A channel would have added a group, a request and success schema pair, a guard, a handler and a test to the closed surface in order to return a string the renderer could not have read any other way.

## Considered options

- **A `app:version` channel.** Symmetrical with `app:state` and honest about the version being a build fact rather than state. Rejected: `ipc.md` treats adding a channel as a contract change, and this one would exist only to carry a value that never varies; the renderer already receives one whole state per mutation, so the constant rides for free.
- **Write the version into the document from the scheme handler.** The scheme already writes `data-theme` before the bytes leave main, so the same handler could write `data-version`. Rejected: it makes the document a second carrier of app metadata next to the state, and only the packaged path has that handler — development would need its own branch, which is exactly the two-behaviour split ADR-0002 refuses.
- **A Vite `define` constant in the renderer.** No main-process involvement at all. Rejected: the value would then be baked into the renderer bundle rather than read from the installed app, so About would show what was built, not what is running.

## Consequences

- A push carries one short string that never changes. That is cheaper than a channel, and the state stays exactly one value.
- `appVersion` is validated by the same strict schema as everything else, so a handler that returns a number where a string belongs is a `contract-violation`, not a renderer crash.
- Settings → About (#44) and the Dashboard shell read the same field; neither needs a call of its own before rendering.
- The version is not a setting and is never patched. `settings:set` cannot reach it, because the patch schema is strict.
- If a second immutable build fact appears — an Electron version, a Chromium version — it joins `AppState` the same way rather than starting a metadata channel.
