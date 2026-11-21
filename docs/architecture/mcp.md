# The read-only MCP view

How one agent's MCP configuration becomes one entry, how five agents' entries become one screen, and what the screen is allowed to show. MCP is read-only in the MVP: nothing here writes a config file, connects to a server or resolves a secret.

The descriptor, the sources and the codec interface are [`adapters.md`](adapters.md)'s; attribution, precedence and shadowing are [`discovery.md`](discovery.md)'s; the bridge, the envelope and `AppState` are [`ipc.md`](ipc.md)'s. Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md). The paths and formats behind every row below are in [`docs/research/agent-resource-formats.md`](../research/agent-resource-formats.md), re-verified 2026-11-17; that document is evidence, this one is normative.

## Scope

Owned here: the entry's wire shape, per-agent normalisation and transport derivation, enablement, the masking rule, the mapping and label table, the snippet and Copy as JSON's content, the entry's place in the attention list, and the tests this implies.

Owned elsewhere, and not restated:

| Concern                                                                    | Owner                                                                                      |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Descriptor, source roles, codec interface, codes for a source that fails   | [`adapters.md`](adapters.md) — except the one code this document adds                      |
| Scan algorithm, attribution, precedence, name normalisation, shadowing     | [`discovery.md`](discovery.md)                                                             |
| Bridge groups, envelope, `AppState`, gates on a path                       | [`ipc.md`](ipc.md)                                                                         |
| Screen layout, row and column arrangement, sorting, empty and error states | unowned — #8 covered the Skills section only, in [`skills-ux.md`](../product/skills-ux.md) |
| Logging of normaliser problems                                             | [`diagnostics.md`](diagnostics.md)                                                         |

Three consequences of decisions already taken are not revisited: MCP is `read` capability only, so there is no `serialize` and no write path; every entry the file contains is visible, because a read-only view that drops things teaches the user the wrong file contents; and no server identity is persisted, so a row is a name, not a proven server.

## Terms

- **MCP entry** — one agent's configuration for one named MCP server.
- **Transport** — how an agent reaches a server: `stdio`, `http`, `sse` or `ws`.
- **Value state** — whether a configuration value is shown, shown as a reference, or masked.

## The entry

```ts
type McpServerEntry = {
  name: string
  transport: Transport
  rawType?: string
  command?: string
  args?: readonly string[]
  env?: Readonly<Record<string, McpValue>>
  envFile?: string
  cwd?: string
  url?: string
  headers?: Readonly<Record<string, McpValue>>
  enablement: 'on' | 'off' | 'unknown'
  extra: Readonly<Record<string, ExtraValue>>
}

type Transport = 'stdio' | 'http' | 'sse' | 'ws' | 'unknown'

type McpValue =
  { kind: 'shown'; value: string } | { kind: 'reference'; value: string } | { kind: 'masked'; digest: string }

type ExtraValue = McpValue | number | boolean | null | readonly ExtraValue[] | { readonly [key: string]: ExtraValue }
```

Six rules make this shape load-bearing:

1. **Nothing is dropped.** Everything the normaliser recognises has a field; everything else lives in `extra`, with every string leaf converted to a `McpValue`. A well-formed `type` never appears in `extra` — `rawType` carries it, because a value masked by `extra`'s own rule would hide the one field that explains a disagreement between agents. A malformed non-string `type` falls through to `extra`, because nothing is dropped.
2. **The wire type is the model.** These are the types `AppState` carries and the schemas in `src/shared/` parse; there is no second representation for display and no re-read at render time.
3. **Masked at normalisation, once.** The mask is applied by the normaliser in main, so the index, the wire and the clipboard all hold the same masked value. Nothing unmasks anything, anywhere.
4. **`name` is the map key.** It is the key the file used, trimmed. Grouping and display spelling follow [`discovery.md`](discovery.md)'s name normalisation, so a row's spelling is the first agent's in registry order.
5. **No entry is invented.** An entry missing from the file produces no entry; the source is absent, not empty, and the row shows the agent as absent rather than configured. A file that exists and holds nothing — zero bytes, or whitespace — declares no entries and produces **no problem**: `parse-error` is for content that is present and does not parse ([ADR-0011](../adr/0011-an-empty-config-file-is-an-empty-source.md)).
6. **JSON-shaped, always.** No functions, dates or class instances, per [`ipc.md`](ipc.md)'s wire rules.

`enablement` is required because it is three-valued — see [Enablement](#enablement). Every other field is optional because no agent populates them all.

## Transport

`transport` is the column that makes the cross-agent comparison work, so it is derived by each agent's own rule rather than by one shared heuristic. The same shape is a working `http` server in Cursor and a configuration error in Claude Code, and the view reports both honestly.

| Agent                      | What decides                                                        | Declarations and their mapping                                                                | Declares nothing, or unclearly                                                                                      |
| -------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Claude Code                | `type`; absent means `stdio`, unless a `url` is present             | `stdio`→`stdio`, `http` and `streamable-http`→`http`, `sse`→`sse`, `ws`→`ws`, `sdk`→`unknown` | `url` without `type`→`unknown` (Claude Code reads it as stdio, then skips it); `command`→`stdio`; neither→`unknown` |
| Codex                      | shape only; `type` is not a field and unknown keys are ignored      | —                                                                                             | `command`→`stdio`, `url`→`http`, both→`unknown`, neither→`unknown`                                                  |
| OpenCode                   | `type`, which is required                                           | `local`→`stdio`, `remote`→`http`                                                              | missing or outside `local`/`remote`→`unknown`                                                                       |
| Cursor                     | shape; the IDE ignores `type` and routes on `command` against `url` | —                                                                                             | `command`→`stdio`, `url`→`http`, both→`unknown`, neither→`unknown`                                                  |
| Copilot, portable          | `type`, optional, default `local`                                   | `local` and `stdio`→`stdio`, `http` and `streamable-http`→`http`, `sse`→`sse`                 | absent with `command`→`stdio`; absent with `url`→`http`; else `unknown`                                             |
| Copilot, VS Code `servers` | `type`, required                                                    | `stdio`→`stdio`, `http`→`http`, `sse`→`sse`                                                   | anything else→`unknown`                                                                                             |

`rawType` carries the file's own declaration verbatim whenever it had one, so Cursor's ignored `type: "sse"` and Codex's stray `type = "http"` remain visible instead of being silently normalised away. `transport` is a display class, not a promise: it says how the entry is shaped, never that the server would connect.

**`unknown` always comes with a reason.** Every `unknown` in the table above is a `resource-broken` problem with code `entry-invalid`, which makes the Installation `Broken` and puts it on the Dashboard's attention list. The problem's `entry` names the map key it concerns, so the other servers in the same file stay read and Detected. That is the point: an agent that silently skips a server is a worse problem than a drifted skill, and `entry-invalid` is the deliberate addition to the closed taxonomy in [`adapters.md`](adapters.md) — an entry the agent would refuse to load.

Where an agent's parser rejects the whole file over one bad entry — Codex hard-errors its entire `config.toml` on `command` plus `url` — the view still reports the other entries as read and marks the offending one. A view that blanks four servers because of a fifth is not a view, and the problem text names the entry, so nothing is hidden.

## Fields and labels

One table, two jobs: it is the normalisation mapping and it is the label table the UI renders, so each column shows each agent's own spelling rather than a vocabulary the user will not find in their file.

| Field        | Claude Code                                 | Codex           | OpenCode      | Cursor                     | Copilot portable           | Copilot VS Code   |
| ------------ | ------------------------------------------- | --------------- | ------------- | -------------------------- | -------------------------- | ----------------- |
| container    | `mcpServers`                                | `[mcp_servers]` | `mcp.servers` | `mcpServers`               | `mcpServers`               | `servers`         |
| `name`       | map key                                     | map key         | map key       | map key                    | map key                    | map key           |
| `command`    | `command`                                   | `command`       | `command[0]`  | `command`                  | `command`                  | `command`         |
| `args`       | `args`                                      | `args`          | `command[1:]` | `args`                     | `args`                     | `args`            |
| `env`        | `env`                                       | `env`           | `environment` | `env`                      | `env`                      | `env`             |
| `envFile`    | —                                           | —               | —             | `envFile`                  | —                          | `envFile`         |
| `cwd`        | —                                           | `cwd`           | `cwd`         | —                          | `cwd`                      | `cwd`             |
| `url`        | `url`                                       | `url`           | `url`         | `url`                      | `url`                      | `url`             |
| `headers`    | `headers`                                   | `http_headers`  | `headers`     | `headers`                  | `headers`                  | `headers`         |
| `enablement` | `projects[*].disabledMcpServers` — not read | `enabled`       | `disabled`    | — not in the file          | `settings.json` — not read | — not in the file |
| `rawType`    | `type`                                      | —               | `type`        | `type`, ignored by the IDE | `type`                     | `type`            |

Everything else goes to `extra` verbatim, one key at a time: `headersHelper` and `timeout`/`alwaysLoad` (Claude Code); `env_vars`, `env_http_headers`, `bearer_token_env_var`, `http_headers_helper`, `required`, `auth`, `oauth`, `tools` and the timeout pair (Codex); `oauth`, `codemode`, `protocol`, `pool` and the timeout object (OpenCode); `auth` (Cursor); `tools`, `deferTools`, `oidc` and the `oauth*` fields (Copilot portable); `dev`, `sandbox`, `sandboxEnabled` (Copilot VS Code).

**Three deliberate losses, each stated rather than hidden.**

- **OpenCode's argv is split.** `command` is an array holding the executable and its arguments, so `command[0]` becomes `command` and the rest become `args`. The split is what makes the comparison column meaningful, and it loses nothing the file was expressing — Agent Hub never writes the entry back.
- **Codex's `env_http_headers` names variables, not values.** It stays in `extra` under the variable-reference allowance, so the view shows that `Authorization` comes from `MY_TOKEN` rather than pretending `MY_TOKEN` is the header value.
- **VS Code's file-level `inputs` section is not an entry.** It is not shown; the `${input:…}` reference that points at it stays visible verbatim in whichever value used it.

## Enablement

A server can be configured and switched off, and three of the five agents keep that fact outside the entry — or outside the file Agent Hub reads. So the field is three-valued, and `unknown` is a real answer rather than a bug:

| Agent                      | Where the flag lives                       | Maps to      |
| -------------------------- | ------------------------------------------ | ------------ |
| Codex                      | `enabled` on the entry, default `true`     | `on` / `off` |
| OpenCode                   | `disabled` on the entry, default `false`   | `on` / `off` |
| OpenCode, deprecated shape | `enabled` on the entry, default `true`     | `on` / `off` |
| Claude Code                | per-project name lists in `~/.claude.json` | `unknown`    |
| Copilot                    | `~/.copilot/settings.json`                 | `unknown`    |
| Cursor                     | the app's own storage                      | `unknown`    |

**`unknown` never renders as `on`.** "Configured but not necessarily running" and "running" are different facts, and the read-only view exists to stop that confusion rather than cause it. Reading the adjacent files is a deferral, not an oversight — [Deferrals](#deferrals).

## Masking

The model holds no literal secret. That is a structural rule, not a cosmetic one: a value is masked where it is read, so it is masked in the index, masked over the bridge, masked in the snippet and masked on the clipboard. The reasoning is [ADR-0004](../adr/0004-secrets-never-enter-the-view-model.md); this section is the rule.

**Three value states.** A string that is an interpolation reference is `reference` and is shown verbatim, always, in every field: `${VAR}`, `${VAR:-default}`, `$VAR`, `${env:NAME}`, `${userHome}`, `${workspaceFolder}`, `${input:…}`, `${command:…}`, `{env:VAR}`, `{file:path}`. A reference names where a value lives; showing it is the whole point of the view. A string that is anything else, in a masked position, is `masked`. Everything else is `shown`.

**What is masked.** Every value in `env` and every value in `headers`, with no key-name heuristics — `NODE_ENV=production` is masked alongside `GITHUB_TOKEN`, because a rule that guesses from names is wrong in both directions and this screen has no second chance to be right. In `extra`, every string is masked unless its **key** is in a closed allowlist, at any depth: `type`, `command`, `url`, `cwd`, `envFile`, `args`, `env_vars`, `bearer_token_env_var`, `env_http_headers`, `scopes`, `tools`, `enabled_tools`, `disabled_tools`. The first six are structural — they say what the entry does. The last seven name a variable, a scope or a tool, which are not secrets and whose masking would misrepresent reachability. For an object-valued key such as `env_http_headers`, the key's direct values inherit its allowance — the header name maps to a variable name — but a nested object starts a new key context and is masked again unless its own key is allowlisted.

**A mask stays comparable.** A masked value carries a short stable digest of the value — four hex characters — so equal values look equal and different values look different across agents. Without it a comparison screen would render four different API keys identically. The digest is a comparison aid, not a secret: a value short enough to guess is a value whose digest confirms the guess, which is an accepted limit rather than a promise.

**Masking also feeds the log's scrub set.** Masking here is where a literal value is last seen by the app, so the normaliser registers every literal it masks in `env` and `headers`, of 8 characters or more, and the log writer redacts any later occurrence of it — an interpolated error message, a stack frame — before a line is written ([`diagnostics.md`](diagnostics.md)). The registry lives for the process and is never persisted; the gaps below stay gaps, because a value that is shown is never registered.

**Three named gaps**, stated because a silent one would be a lie:

- A secret passed as a CLI flag inside `command` or `args` is displayed. Masking the command would defeat the screen.
- A credential embedded in a `url` — userinfo or a query parameter — is displayed. The rule masks values that live under a key, and a URL's parts have none; parsing URLs per agent, with `unix://` and `pipe://` exceptions, is not worth three lines of the screen.
- An `envFile` is shown as the path it is. Agent Hub does not read it, so it does not mask what is inside it — and does not pretend to.

**Interpolation is never resolved**, in any field, for any agent. This is a viewing surface; resolving `${VAR}` would mean reading the environment and turning a name into a secret for no reason the screen needs.

## The snippet and Copy as JSON

The drill-down shows one normalised entry per agent, rendered as JSON in a fixed field order — `transport`, `rawType`, `enablement`, `command`, `args`, `cwd`, `url`, `env`, `envFile`, `headers`, `extra` — with empty fields omitted. The order is fixed so the eye can compare two agents without re-reading labels, and it does not depend on which agent said what.

`Copy as JSON` copies one agent's entry, as a one-entry map keyed by the server's name:

```json
{
  "github": {
    "transport": "stdio",
    "enablement": "on",
    "command": "npx",
    "args": ["-y", "@modelcontextprotocol/server-github"],
    "env": { "GITHUB_TOKEN": "<hidden>" }
  }
}
```

- **Masked, always.** The clipboard gets what the screen has, because a rule that protects the screen and not the clipboard protects nothing. A masked value is `<hidden>` there: a placeholder that says a value exists, rather than a hex digest that reads like a value.
- **A map, not a bare entry.** The name is what every agent's file keys on, so the paste target is whichever slice the destination uses.
- **Pretty-printed, two spaces, trailing newline**, because the destination is a file a human edits.
- **Per agent, never per row.** `mcp:copyJson({ agentId, name })` already says so; there is no copy-all. A row can span four agents whose entries disagree, and one button that merged them would be inventing the identity the view refuses to have.
- **Gated by `mcpView === 'snippet'`**, per [`adapters.md`](adapters.md); a `Reveal in Finder` on the source file is the only route to a real value, and `RevealTarget` already carries `{ kind: 'source', agentId, sourceId }` for it.

No field-level diff is computed: no "args differ", no "2 env keys only in Claude Code". Every agent's `env` and `headers` values arrive masked, and no server identity is persisted, so a diff would assert sameness and difference the app cannot actually see. Making the masks comparable — the digest — is the honest version of that feature, and it is all the MVP does.

## The row

A row is a name, not a server: [`scope.md`](../product/scope.md) settles that entries are compared by trimmed, case-normalised name and that no identity is persisted, and [`discovery.md`](discovery.md) owns the normalisation itself.

- **At most one entry per agent per row.** OpenCode declares four sources and Copilot two, so one agent can name the same server twice; the higher-precedence source wins and the loser is recorded as shadowed and is not drawn. There is nothing to remove on a read-only kind, so a second column for it would only confuse.
- **Three presence states, not two.** Present, absent, and unknown — unknown being an agent whose MCP kind is `unavailable`, `unreadable` or `partial`, where "no entry" would be a claim the app cannot make.
- **Unmatched entries stand alone**, and a row whose only entry is `Broken` still appears, with the problem attached.

## Deferrals

| Deferred                                                                                                               | Why not now                                                                                                | Traced to                              |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Field-level difference highlighting                                                                                    | Masked values and no identity make "same" and "different" claims the app cannot support                    | the MCP screen decision, still unowned |
| Enablement from adjacent files: Claude Code's per-project lists, Copilot's `settings.json`                             | Per-project state in a home-scope view, and a design question about what a project-scope server means here | post-MVP                               |
| Resolving interpolation, reading `envFile`, or any secrets management                                                  | A viewing surface; `scope.md` rules secrets handling out                                                   | map's Out of scope                     |
| Writing MCP configuration, or a `serialize` hook                                                                       | Read-only kind in the MVP                                                                                  | [`adapters.md`](adapters.md)           |
| Connection testing, spawning servers, validating that an entry works                                                   | Out of scope, and a network request                                                                        | map's Out of scope                     |
| Project-scope MCP files: `.mcp.json`, `.codex/config.toml`, `.cursor/mcp.json`, `.vscode/mcp.json`, `.github/mcp.json` | The MVP scans nothing below the home directory                                                             | [`scope.md`](../product/scope.md)      |
| Any handling of OpenCode's deprecated `mcp` shape beyond a low-precedence source                                       | The upstream shape is deprecated and its removal leaves one less source                                    | [`adapters.md`](adapters.md)           |

## Tests this model implies

Against a fixture home, `HOME` overridden (`AGENT_HUB_HOME`; [ADR-0007](../adr/0007-fixture-home-is-agent-hub-home.md)), one config file per agent:

- each agent's file normalises to the entries and fields in the label table, including `environment`→`env`, `command[0]`→`command`, `http_headers`→`headers` and `envFile`;
- every unrecognised key survives in `extra`, and no test can produce an entry that lost a key;
- `url` with no `type` yields `transport: 'unknown'` and an `entry-invalid` problem for Claude Code, and `http` for Cursor, from the same fixture text;
- `command` plus `url` yields `entry-invalid` for Codex and Cursor, and Codex's other entries from the same file are still read;
- one `entry-invalid` names its offending entry and its siblings in the same file stay Detected, including when the invalid entry is the lower-precedence copy of a name;
- Copilot's portable shape with `command` and no `type` is `stdio`, while its VS Code `servers` shape with no `type` is `unknown` with `entry-invalid`, from one fixture;
- `type: "sdk"` yields `unknown` with `entry-invalid`, and `rawType` is `"sdk"`;
- `sdk` in Cursor's file, or `type = "http"` in Codex's, produces no `entry-invalid` and is visible in `rawType`;
- `enabled = false` (Codex), `disabled = true` (OpenCode V2) and `enabled = false` (OpenCode legacy) all yield `enablement: 'off'`, and its absence yields `'on'`; Claude Code, Cursor and Copilot yield `'unknown'`;
- a literal `env` value and a literal `headers` value are `{ kind: 'masked' }` with equal digests for equal inputs and different digests for different inputs, across agents;
- every interpolation syntax in the reference list round-trips verbatim in `env`, `headers`, `args` and `url`, and is `{ kind: 'reference' }` in the two masked positions;
- `env_vars`, `bearer_token_env_var`, `env_http_headers`, `tools` and `scopes` survive unmasked by key, while `extra.oauth.client_secret` is masked and an object nested under `tools` is masked again;
- a schema test asserts no `string` can appear where a `McpValue` is expected, so nothing unmasked can cross the bridge;
- Copy as JSON produces a one-entry map, two-space indented, newline-terminated, with `<hidden>` for every masked value and references verbatim;
- a zero-byte config file and a whitespace-only one each yield no entries and no problem, while a truncated file yields `kind-unavailable` with `parse-error` — the same fixture, one character apart;
- two sources naming one server produce one entry per agent, the higher-precedence source's, and a shadowed record.
