# Agent adapters

The contract every adapter implements: where one agent keeps each kind of Resource, how those files are read, and on which kinds Harnspace may act. Five first-party adapters are the only implementations — there is no plugin API and no third-party surface.

Vocabulary is in [`GLOSSARY.md`](../../GLOSSARY.md). The paths and formats behind every row of the matrix, with their sources, are in [`docs/research/agent-resource-formats.md`](../research/agent-resource-formats.md); that document is evidence, this one is normative.

## Scope

Owned here: the descriptor shape, the source model, the codec interface, per-resource outcomes and how they map to Installation status, the error taxonomy, the capability vocabulary, the registry, module layout, and the five-agent matrix.

Owned elsewhere, and not restated:

| Concern                                                                                                               | Owner                              |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Precedence, duplicate-name resolution, neutral-directory attribution, drift detection, scan progress and cancellation | [#4](discovery.md)                 |
| Preview, backup, atomic write, verify, restore                                                                        | [#5](write-path.md)                |
| IPC envelope and process boundaries                                                                                   | [`ipc.md`](ipc.md)                 |
| Persistence of installations and the managed record                                                                   | [`data.md`](data.md)               |
| MCP entry shape, per-agent normalisation, masking, snippet and Copy as JSON                                           | [`mcp.md`](mcp.md)                 |
| Logging of codec problems                                                                                             | [`diagnostics.md`](diagnostics.md) |

Three consequences follow from decisions already made on the [map](https://github.com/maniac23/harnspace/issues/1) and are not revisited here: adapters are first-party only; there is exactly one registry; an adapter is a descriptor plus codecs, never a class per agent.

## Terms

- **Adapter descriptor** — the data half: sources, detection roots, capabilities. Portable, inert, inspected by everyone.
- **Adapter codec** — the code half: reads a source into Resources. A writable skill is written by the shared write path, not by a codec. Runs only in the main process.
- **Source** — one location an agent reads one kind from, and whether it is the agent's own or a compatibility location.
- **Capability** — whether Harnspace may read, or read and write, one kind for one agent.
- **Writable agent** — an agent whose adapter supports skill install and remove.

## The descriptor

```ts
type AgentId = 'claude-code' | 'codex' | 'opencode' | 'cursor' | 'copilot-vscode'
type ResourceKind = 'skill' | 'plugin' | 'mcp'
type HomePath = `~/${string}`

type AdapterDescriptor = {
  agentId: AgentId
  displayName: string
  verification: { status: 'verified' } | { status: 'unverified'; note: string }
  rootPath: readonly HomePath[]
  capabilities: Capabilities
  sources: readonly SourceDescriptor[]
}

type SourceDescriptor = {
  id: string
  kind: ResourceKind
  path: HomePath
  role: 'native' | 'compat'
  shape: 'dir' | 'file'
  format: 'skill-md' | 'json' | 'jsonc' | 'toml'
  layout?: 'skill-dir' | 'flat-or-nested' // skill, shape dir
  pluginRoot?: { depth: number; manifest: string } // plugin, shape dir
  pluginList?: string // plugin, shape file: key path to a list in a config
  slice?: string // mcp, shape file
  exclude?: readonly string[] // mcp: keys at the slice that hold containers, not entries
}
```

Ten rules make this shape load-bearing:

1. **Data only.** No functions, dates or class instances; the descriptor survives `structuredClone` and a round trip over IPC unchanged.
2. **Home-relative always.** No absolute path appears in a descriptor. The main process resolves `~` against the home root of the scan, which tests override, so no test can reach a real agent directory.
3. **Availability is `rootPath`.** An agent is available when any entry in `rootPath` exists. This is separate from sources on purpose: Codex's own root is `~/.codex` while its skills live in `~/.agents/skills`, and Copilot is reachable with a VS Code profile but no CLI. A missing root is not an error and produces no problem.
4. **Ascending precedence.** Sources are ordered from lowest to highest precedence; later wins. OpenCode's documented order (`.claude` → `.agents` → native, research line 55) is the general convention, and it puts the agent's own directory last.
5. **One native skill source per writable agent.** That source is the install target — there is no `installTarget` flag to fall out of sync with `role`. Asserted by the schema.
6. **Stable, agent-local source ids** — `<kind>-<role>[-<qualifier>]`, e.g. `skills-native`, `skills-compat-claude`, `plugins-root`, `mcp-user`. #4 and #5 refer to a source by id rather than re-deriving it from a path.
7. **No schema version.** Descriptors ship inside the app; there is no third party to negotiate with. A consumer that needs a version is a sign that third-party adapters have arrived, which is out of scope.
8. **Absence is silent.** A source that does not exist produces neither an Installation nor a problem. An inferred path that turns out to be wrong costs one line of data, not an error state.
9. **A source is a location the user writes to.** Packs an agent syncs from its own catalogue (`~/.cursor/skills-cursor`, `~/.codex/skills`) are inventory that agent owns, not Sources; a bundle is visible as a Plugin, never as its contents ([ADR-0009](../adr/0009-vendor-managed-packs-are-not-sources.md)).
10. **Verification is a closed fact, not a quality score.** `{ status: 'verified' }` means the adapter's read path has been confirmed against the real agent; `{ status: 'unverified', note }` means it has not, and the note names what is unproven. All five descriptors are `verified`: the 2026-12-02 release-gate round-trip observed Cursor 3.32.25's own Customize → Skills list load a fixture from each of its three skill sources, and its Customize → MCPs list load a temporary `~/.cursor/mcp.json` entry. Setup and Agents render the fact beside availability, and only `unverified` carries a label, so a verified adapter never looks provisional. The note lives in the `unverified` variant, so an unverified descriptor cannot exist without saying what it does not know; proving the read path replaces that one field.

The descriptor is validated with Zod when the registry module is imported, invariants included. A malformed descriptor is a programming error, so it fails loudly rather than degrading at runtime.

## Sources by kind

| Kind   | `shape` | `format`                | `path` points at                                              | Kind-specific field                                                                                                                                                        |
| ------ | ------- | ----------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Skill  | `dir`   | `skill-md`              | the directory holding skill directories (or flat `.md` files) | `layout`: `skill-dir` = one directory per skill containing `SKILL.md`; `flat-or-nested` = OpenCode, flat `<id>.md` at the root or `<dir>/SKILL.md` nested up to six levels |
| Plugin | `dir`   | `json`                  | the directory whose subtree holds plugin directories          | `pluginRoot`: `depth` = levels from `path` to a plugin directory; `manifest` = manifest path relative to the plugin directory                                              |
| MCP    | `file`  | `json`, `jsonc`, `toml` | one configuration file                                        | `slice`: key path to the server map inside the file, e.g. `mcpServers`, `mcp.servers`, `mcp_servers`                                                                       |

`slice` is data because the extraction is mechanical: one shared extractor walks the key path for every JSON, JSONC and TOML file, and the only per-agent code is entry normalisation. `layout` and `pluginRoot` are data for the same reason — they describe shape, not meaning.

Each kind-specific field is legal on its own kind and nowhere else: `layout` requires `kind: 'skill'` and `shape: 'dir'`; `pluginRoot` requires `kind: 'plugin'` and `shape: 'dir'`, with `depth ≥ 1`; `pluginList` requires `kind: 'plugin'` and `shape: 'file'` (OpenCode's `plugins` array); `slice` requires `kind: 'mcp'` and `shape: 'file'`, and `exclude` requires `kind: 'mcp'` (the one key at that slice which is a container rather than an entry — OpenCode's deprecated `mcp` shape holding `servers`). The schema rejects an unused field rather than ignoring it, so a source cannot look like it says more than it does.

**One directory can serve four agents.** `~/.claude/skills` is Claude Code's native source and a compatibility source for OpenCode, Cursor and Copilot; `~/.agents/skills` is Codex's native source and a compatibility source for OpenCode, Cursor and Copilot. Installing into either therefore yields several Installations over one set of files, and removing the Managed one deletes files other agents were reading. Which agent owns which Installation, and how a shared directory counts each reader, is #4's attribution rule; the source list is what makes that rule expressible, and the removal preview naming every path and every other reader is what makes it safe. Why compatibility locations are sources at all: [ADR-0001](../adr/0001-compatibility-sources-count.md).

## Codecs

```ts
type AdapterHooks = {
  readSource(source: SourceDescriptor, env: CodecEnvironment): Promise<SourceReadResult>
  normaliseMcpEntry?(name: string, raw: unknown, source: SourceDescriptor): McpServerEntry
}
```

`readSource` is required for every source the descriptor declares. `normaliseMcpEntry` is required when any source has `kind: 'mcp'`, because transport vocabularies differ (`local`/`remote`, `type`, `url` versus `command`). Its arguments are the map key — the entry's name, which lives outside the entry's own value — the entry's value, and the source that was read, because one agent can read two MCP formats with different rules (Copilot's portable `mcpServers` and VS Code's `servers`).

**A writable skill is installed and removed by the write path, not by a per-agent hook** ([ADR-0013](../adr/0013-writes-are-shared-not-adapter-hooks.md)). The capability declares the affordance and requires exactly one native skill source (rule 5), which is the target; the plan copies a directory, and no agent's skill format needs agent-specific writing beyond that copy. A `validateSkill`/`installSkill` pair would restate the shared sequence per agent for no gain, and would be a second truth about what a write does. If a future agent needs a different write shape, that is when a hook and this section change together.

**The manifest rules are exported, not restated.** Each adapter's `SkillRules` — required fields, folder-name matching, Copilot's casing and length limit — is a named export beside its codec, and `skill-rules.ts` maps every `AgentId` to its rules. The scan and `planInstall` both call `inspectSkillManifest` with the **target** agent's rules, so a source the follow-up scan would call Broken is refused before backup instead of being promised as Managed. Adding an agent cannot skip the write path's copy: the map is exhaustive over `AgentId`.

**There is no `serialize`, and that is deliberate.** No kind is writable except skills, and installing a skill copies a directory — it does not compose a manifest. Adding a serializer now would specify a contract no code implements. When a plugin or MCP kind becomes writable, `serialize` is added without touching the descriptor: every write target is already a source.

```ts
type SourceReadResult = {
  sourceId: string
  status: 'read' | 'absent' | 'unreadable'
  resources: readonly ParsedResource[]
  problems: readonly Problem[]
}

type ParsedResource = {
  agentId: AgentId
  kind: ResourceKind
  sourceId: string
  id: string // per agent, may be path-derived, never persisted
  name: string // display identity, from frontmatter or manifest
  path: HomePath
  files?: readonly { path: HomePath; size: number }[] // skills: every file, so previews can count
  frontmatter?: Readonly<Record<string, string>> // skills: top-level keys and display values
  treeHash?: string // skills: only where more than one copy of the name exists
  manifest?: PluginManifest // plugins: { name, version?, description? }
  bundle?: PluginBundle // plugins: contents and newest file time, when the manifest was read
  mcp?: McpServerEntry // mcp
}

type PluginBundle = {
  contents: {
    skills: number
    commands: number
    agents: number
    hooks: number
    mcpServers: number
  }
  modifiedAt: string // ISO 8601, newest file time the walk saw
}
```

**A bundle's own facts.** A plugin resource whose manifest was read also carries `bundle`, because the detail pane prints what is inside and when it changed and the renderer cannot walk the tree ([ADR-0015](../adr/0015-plugin-detail-reads-the-bundle.md)). The walk visits every file in the bundle within the cap, so `modifiedAt` is the newest mtime it saw; the counts come from the folders and files above. `skills`, `commands` and `agents` count immediate entries in the bundle folders of those names; `hooks` counts the entries in `hooks/hooks.json`'s `hooks` object; `mcpServers` counts the entries in the bundle's root `mcp.json` or `.mcp.json`, read with the same rules as [`mcp.md`](mcp.md). An absent folder or file counts zero. `modifiedAt` is never the bundle directory's own mtime. On the cap, or on a nested file that cannot be parsed, `bundle` is absent and the resource carries the problem, so the detail says contents are unknown rather than printing a partial count. OpenCode's modules are `pluginDetail: 'summary'` and never carry a `bundle`: there is no manifest and no bundle to walk.

Three rules on outcomes:

- **A codec never throws for a problem on disk.** Per-resource failures are returned as `problems`; a throw is a bug, so assert instead. One malformed `SKILL.md` never fails a source or an agent.
- **A source read is complete or absent.** `status: 'absent'` yields no resources and no problems. `status: 'unreadable'` yields a `kind-unavailable` problem and no resources, and must not be confused with an empty source. A read truncated by the scan's caps is still `status: 'read'`, with a `kind-partial` problem ([discovery.md](discovery.md)).
- **A resource Broken is still a resource.** It appears in `problems` with its path and reason and remains visible in the UI, because a Broken Installation the user cannot see is one they cannot remove.

**Skill identity.** The adapter reports both `id` and `name`. `id` exists because OpenCode derives ids from paths, case-sensitively, and treats frontmatter `name` as a label only (research line 56); it is never persisted and never used as a key. `name` is the identity consumers group by, and grouping rules — duplicate names across sources, precedence between them — belong to #4. The glossary's rule that a skill is normally a directory containing `SKILL.md`, and occasionally a single Markdown file, is by design: **installs always write a directory containing `SKILL.md`**, which every writable agent accepts, so the flat form is something Harnspace reads, removes and restores but never creates. Removing one uses the same write path on that single file ([write-path.md](write-path.md#remove)).

`files` exists so that a preview can report a file count before a write, so that the detail pane can print a path and a size, and so that removing a flat-file skill deletes a file rather than a directory. It is not a recursive listing of the source.

**Normalised MCP entry.** `McpServerEntry` and the `McpValue` type that carries its masked values are defined in [`mcp.md`](mcp.md), which owns the shape, the per-agent mapping, the transport union and the masking rule. Two things are this document's business: `normaliseMcpEntry` returns one entry per server in the source, and it masks as it normalises, so no literal `env` or `headers` value ever enters the scan result. Interpolation — `${VAR}`, `${env:NAME}`, `{env:VAR}`, `${input:…}` — is preserved verbatim and never resolved: this is a viewing surface, and secrets handling is out of scope.

## Outcomes and Installation status

| Codec outcome                                     | Installation status or surface                                                                              | Owner of the mapping |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------- |
| resource returned in `resources`                  | `Detected`, unless the managed baseline matches — then `Managed` or `Drifted`                               | [#4](discovery.md)   |
| `problems` entry with severity `resource-broken`  | `Broken`, listed with its reason                                                                            | this document        |
| `problems` entry with severity `kind-unavailable` | that agent and kind show an error state with Reveal in Finder; other kinds of the same agent are unaffected | this document        |
| `problems` entry with severity `kind-partial`     | that kind is shown as partial, with the reason; what was read stays visible                                 | this document        |
| `status: 'absent'`                                | the kind is empty, or the agent unavailable if no `rootPath` matched                                        | this document        |

Errors are scoped to **(agent, kind)**, never to an agent as a whole: a clobbered `~/.claude.json` must not make Claude Code's skills look unreadable.

## Error taxonomy

Closed. A new code is a deliberate change to this table, not a local decision in a codec.

| Code                     | Severity                                | Raised when                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------ | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source-absent`          | `absent`                                | the source path does not exist. Recorded for diagnostics only; produces no UI state                                                                                                                                                                                                                                                                                                                      |
| `source-unreadable`      | `kind-unavailable`                      | `EACCES`, `EPERM` or any other read failure on the source itself                                                                                                                                                                                                                                                                                                                                         |
| `parse-error`            | `kind-unavailable` or `resource-broken` | a file fails to parse. `kind-unavailable` when the file holds many resources (a config file); `resource-broken` when the file _is_ the resource (a `SKILL.md`)                                                                                                                                                                                                                                           |
| `missing-manifest`       | `resource-broken`                       | a skill directory without `SKILL.md`, or a plugin directory without its manifest                                                                                                                                                                                                                                                                                                                         |
| `missing-required-field` | `resource-broken`                       | `name` or `description` absent where the agent requires it — Codex, Cursor, Copilot and the Agent Skills standard all require both                                                                                                                                                                                                                                                                       |
| `name-mismatch`          | `resource-broken`                       | frontmatter `name` disagrees with the directory name where the agent requires agreement — Cursor and Copilot; Copilot additionally requires lowercase and ≤ 64 characters                                                                                                                                                                                                                                |
| `entry-invalid`          | `resource-broken`                       | an MCP entry the agent would refuse to load: a `url` with no `type` in Claude Code, `command` and `url` together in Codex or Cursor, neither of them anywhere, or a `type` the agent parses and cannot serve — outside `local`/`remote` in OpenCode, `sdk` in Claude Code, anything outside `stdio`/`http`/`sse` in Copilot's VS Code format. The entry stays visible and is `Broken` ([mcp.md](mcp.md)) |
| `encoding-invalid`       | `resource-broken`                       | the file is not valid UTF-8                                                                                                                                                                                                                                                                                                                                                                              |
| `escaping-symlink`       | `resource-broken`                       | a symlink inside a skill resolves outside the directory the skill really sits in. The codec refuses to follow it, so a skill read directly and read through a link agree                                                                                                                                                                                                                                 |
| `unresolvable-symlink`   | `resource-broken`                       | a symlink resolves nowhere: its target is missing or it loops. As a top-level entry the row is Broken and carries no files; inside a skill it breaks that skill. A linked entry that does resolve is read through, never reported                                                                                                                                                                        |
| `too-large`              | `resource-broken`                       | a single file exceeds 1 MiB and is not read for parsing. Starting value, not a product promise                                                                                                                                                                                                                                                                                                           |
| `truncated-listing`      | `kind-partial`                          | a source yielded more entries than the scan will list (10,000). The source is neither unreadable nor fine, so it gets its own severity rather than being forced into one of the two                                                                                                                                                                                                                      |
| `unclassified`           | `resource-broken`                       | the only catch-all. Carries the raw message                                                                                                                                                                                                                                                                                                                                                              |

`Problem` is `{ code, severity, path, message }`, plus an optional `entry` where one file holds many resources: it names the MCP entry the problem concerns, so one invalid entry does not break its siblings in the same config file. `message` is the raw detail, for logs ([`diagnostics.md`](diagnostics.md)); the renderer shows the code's own copy, never the raw message. A degradation that covers a whole source is worded by kind as well as code, because the same code means different things per kind: a plugin source that fails to parse is "the file that lists these plugins", while a plugin resource that fails to parse is a manifest — the kinds' wording lives in `src/renderer/src/derive/problem-copy.ts`.

Semantic validation is limited to the required fields each agent documents. Deeper checks — frontmatter it does not parse, `name` uniqueness inside a source, nested `.git`, executable bits — are not the codec's business.

## Capability vocabulary

```ts
type Capabilities = {
  skill: 'none' | 'read' | 'read+write'
  plugin: 'none' | 'read'
  mcp: 'none' | 'read'
  pluginDetail: 'full' | 'summary'
  mcpView: 'snippet' | 'none'
}
```

A closed vocabulary, and the only source of affordances. No screen may test an agent id, a path, or a file's existence to decide what to offer. `pluginDetail` is meaningless when `plugin` is `none`, and `mcpView` when `mcp` is `none`; the schema refuses the combination rather than leaving it to the reader.

| Action                      | Requires                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install skill, Remove skill | `capabilities.skill === 'read+write'`                                                                                                                                           |
| Reveal in Finder            | runtime: the path exists. Never a capability, so it cannot contradict the matrix                                                                                                |
| Plugin detail               | `plugin === 'read'`; `pluginDetail` selects manifest name, version and description plus the bundle's contents and modified time (`full`), or name and location only (`summary`) |
| MCP snippet, Copy as JSON   | `mcpView === 'snippet'`                                                                                                                                                         |

Because removal requires `read+write`, Cursor and Copilot installations are Reveal-only. Their files still disappear when a Managed Installation in a shared compatibility source is removed — the removal preview names every path and every other reader, which is the safety story, and no exception to this rule is needed.

Disabled-state copy is one generic template plus an optional per-adapter note; the exact wording is part of the still-open empty-and-error-states decision, not of this contract.

## Registry and module layout

```ts
type Adapter = { descriptor: AdapterDescriptor; hooks: AdapterHooks }

export const adapters: readonly Adapter[] = [claudeCode, codex, opencode, cursor, copilotVscode]
```

One frozen array in the main process. Its order is display order. Importing it runs the Zod validation and the capability/hooks assertions described above.

Paths are illustrative and may be renamed by [`ipc.md`](ipc.md); the unit is not:

```
src/shared/adapters/types.ts        // descriptor, outcome, capability types; no code
src/shared/adapters/schema.ts       // Zod schema and invariants
src/shared/adapters/admits.ts       // capability → action, the single affordance function
src/main/adapters/registry.ts       // the frozen array
src/main/adapters/<agentId>/descriptor.ts
src/main/adapters/<agentId>/codecs.ts
```

The descriptor and the capability types live in the shared layer; the codecs and the registry never do. The renderer receives descriptors over IPC ([`ipc.md`](ipc.md)) and imports types only.

## Capability matrix

Read from the descriptor; the sources are what the codecs actually open.

| Agent (`rootPath`)                                                      | Skills                                                                                                                | Plugins                                                                            | MCP servers                                                                                                                    |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `claude-code` (`~/.claude`)                                             | **read+write** · native `~/.claude/skills` (`skill-dir`)                                                              | read / **full** · `~/.claude/plugins`, depth 1, `.claude-plugin/plugin.json` ¹     | read / snippet · `~/.claude.json` → `mcpServers` ⁶                                                                             |
| `codex` (`~/.codex`)                                                    | **read+write** · native `~/.agents/skills` (`skill-dir`)                                                              | read / **full** · `~/.codex/plugins/cache`, depth 3, `.codex-plugin/plugin.json` ³ | read / snippet · `~/.codex/config.toml` → `mcp_servers`                                                                        |
| `opencode` (`~/.config/opencode`)                                       | **read+write** · native `~/.config/opencode/skills` (`flat-or-nested`); compat `~/.claude/skills`, `~/.agents/skills` | read / **summary** · `~/.config/opencode/plugins` plus the `plugins` array ⁷       | read / snippet · `~/.config/opencode/opencode.json` then `opencode.jsonc` → `mcp.servers`, plus the deprecated `mcp` shape ⁵ ⁹ |
| `cursor` (`~/.cursor`)                                                  | read · native `~/.cursor/skills`; compat `~/.agents/skills`, `~/.claude/skills` ⁸ ¹⁰                                  | read / full · `~/.cursor/plugins/local`, depth 1, `plugin.json` ¹                  | read / snippet · `~/.cursor/mcp.json` → `mcpServers`                                                                           |
| `copilot-vscode` (`~/.copilot`, `~/Library/Application Support/Code` ⁴) | read · native `~/.copilot/skills`; compat `~/.claude/skills`, `~/.agents/skills`                                      | read / full · `~/.copilot/installed-plugins`, depth 2, `plugin.json`               | read / snippet · `~/.copilot/mcp-config.json` → `mcpServers`; `~/Library/Application Support/Code/User/mcp.json` → `servers` ⁴ |

Footnotes — the places where the matrix is thinner than it looks, each naming what it was inferred from:

1. **Cursor plugins:** only `~/.cursor/plugins/local` is documented (research lines 13, 46). The location of marketplace-installed plugins is not published, so they are invisible to the MVP. The capability stays `read` because the local inventory is real; the gap is stated rather than hidden.
2. **Claude Code plugins:** the layout is inferred, not documented. Research line 11 says plugins are "installed under `~/.claude/plugins/`" and line 23 that installs are named `name@marketplace`; one directory per plugin with `.claude-plugin/plugin.json` is the shape that follows, and it is a single `pluginRoot` field if the guess is wrong.
3. **Codex plugins:** every cached plugin ships only `.codex-plugin/plugin.json`, at `cache/<marketplace>/<plugin>/<version>/`; none ships a root `plugin.json`, so the manifest name is not a preference. The cache may include plugins fetched but never enabled — enable state lives in `config.toml` (`[plugins."name@marketplace"] enabled`), and reading it is out of scope. The inventory is therefore "cached plugins", which is the closest documented thing to "installed".
4. **Copilot:** the user-profile `mcp.json` path is inferred (research line 65) — if it is wrong, that source is silently absent and the portable config still works. `rootPath` holds two candidates so a VS Code profile without the Copilot CLI still counts as available. Both MCP sources use different slices on purpose: the VS Code format keys on `servers`, the portable one on `mcpServers`. That `servers` format is deprecated upstream with removal expected in February 2027; the source stays until the file stops existing, because today it still holds servers a user configured.
5. **OpenCode config:** `opencode.json` and `opencode.jsonc` are two sources ordered `.json` then `.jsonc`; if both exist, the later wins. The docs do not state which the loader prefers. Both names are read with `format: 'jsonc'`, because OpenCode accepts JSONC in either — an `opencode.json` holding a trailing comma still loads — so reading that file as strict JSON would call a working config unreadable.
6. **Claude Code MCP:** user scope only. A project `.mcp.json` is structurally unreadable here, not merely skipped, because the MVP scans nothing below the home directory.
7. **OpenCode plugins:** modules are JavaScript/TypeScript, not bundles, so `pluginDetail` is `summary` — name and location only, no version or description.
8. **Cursor skills precedence:** the order between Cursor's native directory and its two compatibility directories is undocumented (research line 44). The listed order is a guess, and it only decides which duplicate is shown first — resolution is #4's. `~/.codex/skills` is _not_ in the list even though Cursor reads it: it holds Codex's vendor-synced pack, and reading it for Cursor alone would inventory a cache the agent that owns it does not treat as a user source ([ADR-0009](../adr/0009-vendor-managed-packs-are-not-sources.md)).
9. **OpenCode MCP:** two shapes live in one file. `mcp.servers` is current; `mcp` is deprecated but still parsed, and its entries carry `enabled` where the current shape carries `disabled`. That is four sources — legacy before current, `opencode.json` before `opencode.jsonc` — so a current entry outranks a deprecated one of the same name and neither shape has to guess at the other's polarity.
10. **Cursor verification:** Cursor is `verified`. The 2026-12-02 release-gate round-trip (Cursor 3.32.25, Grok Build bundle) observed its own Customize → Skills list show the `harnspace-roundtrip` fixture one source at a time: only `~/.agents/skills`, only `~/.claude/skills`, and only `~/.cursor/skills` each produced one matching skill with the fixture's description; with none present the list held 53 user skills and the search had no matches. It also observed Customize → MCPs list a temporary `~/.cursor/mcp.json` entry as `harnspace-roundtrip`, under Needs Attention with the expected connection error from the inert command. The compatibility order remains footnote 8's guess; the read path is proven. The other four descriptors are also `verified`; a verified adapter carries no label and no note.

Every path here was verified 2026-11-10 and must be re-verified at implementation. Cursor's three skill sources and its MCP file were observed by Cursor itself on 2026-12-02 (footnote 10). Because paths are data and absence is legal, a wrong path is a one-line correction and never a crash — which is the whole return on the source model.

## Tests this contract implies

Unit tests run against a fixture home, with `HOME` overridden (`HARNSPACE_HOME`; [ADR-0007](../adr/0007-fixture-home-is-harnspace-home.md)), and assert:

- every descriptor's `rootPath` and source paths resolve inside the fixture — a test cannot touch a real agent directory;
- a source with one malformed `SKILL.md` yields a `resource-broken` problem and the other skills in that source, not an exception;
- the write path's source validation and the scan agree: a missing `SKILL.md`, malformed YAML, a missing required field, or a folder-name mismatch returns the same `Problem` code, and every `AgentId` has exported `SkillRules`;
- an unreadable source yields `kind-unavailable` for that kind and does not affect the agent's other kinds;
- a top-level link to a folder outside the source is an Installation holding the referent's files, Detected; a top-level link whose target is missing, and one that loops, are Broken under `unresolvable-symlink` and carry no files;
- a dead link inside a skill makes the skill Broken under `unresolvable-symlink`, and an inner link that leaves the skill's real directory is `escaping-symlink`;
- an `opencode.json` whose only JSONC features are a comment and a trailing comma still reads its plugins and its servers, because OpenCode loads that file;
- a vendor-managed pack yields no Installation for any agent: fixture trees for `~/.cursor/skills-cursor` and `~/.codex/skills` produce zero rows, including no Broken one;
- a Codex plugin cache laid out as `<marketplace>/<plugin>/<version>/.codex-plugin/plugin.json` yields one plugin per version directory, found at depth 3, and a plugin without that manifest is Broken rather than absent;
- a readable plugin bundle reports its own folder counts, its MCP declarations and the newest file time; an absent `skills/` counts zero, a manifest that cannot be read yields no `bundle` at all, and an OpenCode module carries none;
- every capability in the matrix has a matching hook, and every hook has a matching capability;
- every descriptor is `verified` with no note; the schema rejects `unverified` without a note and `verified` with one;
- Setup and Agents render the `Unverified` label and its note for a synthetic unverified descriptor and no label for a verified one; every shipped adapter is verified, and every Agents card states the descriptor's capability for skills, plugins and MCP;
- a resource-broken problem that names an MCP `entry` makes only that Installation Broken; its siblings in the same config file stay Detected;
- the affordance function agrees with the matrix for all five agents, so a disabled control can never come from anywhere else.

## Deferrals

| Deferred                                                                               | Traced to                        |
| -------------------------------------------------------------------------------------- | -------------------------------- |
| `serialize`, and writing plugin manifests or MCP configuration                         | any kind becoming writable       |
| Installing from a git URL (ref, subdirectory, private auth)                            | #5, map's Not-yet-specified      |
| File-level write safety: symlinks, executable bits, nested `.git`, large assets        | #5                               |
| Third-party adapters, and a descriptor version with them                               | map's Out of scope               |
| Project-scope sources and a project concept                                            | map's Out of scope               |
| Multi-target install in one action                                                     | map's Out of scope               |
| Plugin enabled/disabled state (Codex `config.toml`, Claude plugin scopes)              | post-MVP plugin writing          |
| Resolving env interpolation, reading `envFile`, or any secrets handling in MCP entries | [`mcp.md`](mcp.md), out of scope |
| Overwrite, merge and rename on install conflict                                        | #4, #5                           |
