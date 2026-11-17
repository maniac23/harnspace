# Mask MCP secrets where they are read, so no literal value enters the view model

Status: accepted

The read-only MCP view compares five agents' configuration files, and those files hold literal tokens, API keys and header values. We mask them in the normaliser, in the main process, at the moment the file is read, rather than at render time or behind a reveal control. A literal `env` or `headers` value is therefore never in the scan result, never in the SQLite index, never over the IPC bridge, never in a diagnostic record and never on the clipboard; what the model carries instead is a masked value with a short digest of the original. The digest exists because a comparison screen that renders four different API keys identically is a worse screen than one that renders none — equal values look equal, different values look different, and nothing is revealed. Interpolation references (`${VAR}`, `${env:NAME}`, `{env:VAR}`, `${input:…}`) are shown verbatim, because a reference names where a value lives and is not itself a secret.

## Considered options

- **Hold literals in the model and mask in the renderer.** The obvious split, and the one that keeps full fidelity for Copy as JSON. Rejected: the renderer is the process this design treats as untrusted everywhere else, and "the state is a whole value pushed after every change" means a literal would be in the index, in every push and in every state snapshot on disk. It also needs two representations of one field — the thing `ipc.md` refuses.
- **Do not show `env` or `headers` at all.** Simplest and safest. Rejected: environment keys and header names are the most useful part of a cross-agent comparison, and "does this agent get my GitHub token?" is the question the screen exists to answer.
- **Full fidelity with a click-to-reveal toggle.** Rejected for the MVP on two counts: `scope.md` rules secrets handling out, and a reveal control moves the boundary from "the app cannot hold this" to "the app chooses not to show this", which is a promise that survives exactly as long as the next feature.
- **An unsalted keyword heuristic — mask keys that look secret.** Rejected: a list that misses `GH_PAT` and masks `NODE_ENV` is wrong in both directions, and neither error is visible to the user.

## Consequences

- Changing the masking rule requires a rescan and cannot be undone from the index: the persisted scan result holds masks, not originals. This is the cost that makes the decision hard to reverse, and it is the reason it is an ADR rather than a paragraph.
- Copy as JSON mirrors the screen, emitting `<hidden>` for a masked value. There is no full-fidelity copy anywhere, and `Reveal in Finder` on the config file is the only route to a real value.
- Three gaps are accepted and stated in [`mcp.md`](../architecture/mcp.md): a secret passed as a CLI flag in `command`/`args`, a credential embedded in a `url`, and the contents of an `envFile` — which Agent Hub shows as a path and does not read.
- The digest is a comparison aid, not a confidentiality proof: a value short enough to guess is a value whose digest confirms the guess. A secret long enough to matter cannot be recovered from four hex characters.
