# Parse the state where it is composed

Status: accepted

`ipc.md` said **"Main does not parse its own output."** That sentence is replaced: main parses the app state it composes, once, at composition, and the renderer parses what it receives.

The sentence presumed main only forwards values: requests in, handler results out, untouched. The app state is the exception, and it is the one outbound value main constructs rather than relays. Building it by spreading the settings store's value let a new field ride along — TypeScript does not check properties that arrive through a spread — and the renderer's strict schema then refused every push for as long as the field existed. The user saw a Dashboard that stopped updating; the only trace was a `contract-violation` line in the renderer console, several modules away from the field that caused it. The spread is what makes the leak type-check and the strict schema is what makes it fatal; either alone is harmless.

So the composer writes its fields one at a time and parses the result with the wire schema before returning it. The literal is typed as the state, so a field the store starts returning cannot be spread in and cannot be written in; the parse catches the values the types cannot see — a `Date`, an `undefined`, an enum member outside its union — at the composition boundary rather than at the renderer. The failure is a main-local error carrying the Zod issues: the invoker's existing catch recognises it, logs one `state-invalid` event naming the issue paths, and resolves `internal`. Nothing is pushed, no stack crosses the bridge, and no reply code is added. One bug, one log line, one field name.

The renderer keeps every check it has. The client still parses every reply and the store still parses every push; only the boot path stops parsing the same bytes twice, because the bridge client has already put them through the schema. A value the client returned is trustworthy by the same reasoning that lets the invoker trust a parsed request.

## Considered options

- **Make the leak impossible by type alone.** Write the five fields explicitly and let `tsc` carry the guarantee, with no runtime parse. Rejected: types see the shape, not the value. A `Date`, an `undefined` and an enum member outside its union all type-check, and all three are refused by the wire schema; the explicit composition closes the spread and nothing else. A parse is one line at the one place composition happens, and it is the check the renderer would otherwise be the only one to make.
- **Parse every channel's output in the invoker.** One policy for the whole surface, no handler opt-in, and "main parses its own output" becomes a rule with no exception to remember. Rejected: every channel would pay for a defect in one composed value, including channels that return `null` and the write preview, whose plan is the largest reply in the contract. The invoker would also need a second schema table kept in step with the registry, and it is the seam that turns a throw into a reply code — transport, not validation of what composers should already have done. `internal` from a stage no caller can name is worse than a `state-invalid` line that names the field.
- **Leave the renderer as the only outbound check.** The status quo, no code, and one boundary for every reply. Rejected: it makes a bug in main indistinguishable from one in the renderer, and a boundary check reports where a value was refused, not where it was built. The renderer stays the boundary; the composer becomes the first check, which is the difference between a silent Dashboard and a log line naming a field.
- **Assert at composition in development only.** Same parse, skipped in the packaged app. Rejected: validation would behave differently in the build users run, and silent rot matters most there — the same reason production ignores `ELECTRON_RENDERER_URL`. There is no dev-only `parse`.

## Consequences

- `ipc.md`'s rule paragraph is the new sentence, and its table of where Zod runs gains the main, outbound row. A failure there is logged as `state-invalid` at `error` with issue paths and resolves `internal`; the event's catalogue row belongs to [`diagnostics.md`](../architecture/diagnostics.md) and lands with #64.
- The closed code table stays closed. A refused composition needs no code of its own, and `handler-error` remains for handlers that genuinely threw.
- The state source keeps its two dependencies and carries no logging concern: it throws, and the invoker is still the only place that turns a throw into a reply.
- The single parse of the boot value is the bridge client's. A later reader tempted to re-validate at the store "for safety" is re-parsing bytes that have already crossed the schema; the contract's test list is the answer to that.
- Handler output that main only forwards is still unparsed in main. This decision covers the composed state, which is built in main and has no other author to check it.
