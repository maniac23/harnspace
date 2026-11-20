# Agent directory census

What the five agents actually keep on this Mac on **2026-11-20**, read-only, compared line by line with [`agent-resource-formats.md`](agent-resource-formats.md). This is S4's evidence for [#20](https://github.com/maniac23/agent-hub/issues/20): it settles whether R4 (three writable agents can be exercised against real agents) and R6 (the documented shapes match reality) are true, and it lists every place the documents are wrong.

The map is not the territory. The research document was written from vendor docs; this is the first time either has been held against a real home directory.

## What is available

macOS 27.2.1, real home, no fixture.

| Agent             | Version                   | `rootPath`                                         | Skills source populated                           | Plugins                | MCP entries |
| ----------------- | ------------------------- | -------------------------------------------------- | ------------------------------------------------- | ---------------------- | ----------- |
| Claude Code       | 2.1.311                   | `~/.claude`                                        | **no** — `~/.claude/skills` absent                | none                   | 0           |
| Codex             | ChatGPT.app 26.1117.31558 | `~/.codex`                                         | `~/.agents/skills` — 49 skills                    | 16, in `cache/`        | 3           |
| OpenCode          | `opencode` v2.3.2         | `~/.config/opencode`                               | **no** — native absent, 49 via compat             | none                   | 4           |
| Cursor            | 3.31.11 (cask, today)     | `~/.cursor`                                        | `~/.cursor/skills-cursor` — 27 entries, 26 skills | `plugins/local`, empty | 0           |
| Copilot (VS Code) | VS Code 1.147.0           | `~/.copilot`, `~/Library/Application Support/Code` | **no** — 49 via compat                            | empty dir              | 0           |

`codex` is not on `PATH`; the CLI ships inside ChatGPT.app (`…/Resources/codex-cli/CodexCLI.app`) and was never linked. `copilot` is not on `PATH` either — `~/.copilot` exists from an earlier Copilot CLI session and from VS Code. Availability is a directory, so both count as available, exactly as the descriptor intends.

`~/.agents/skills` is not the only skill source on the machine, it is only the largest: **49 skills, 325 files**, every one a directory with a `SKILL.md`, every frontmatter `name` equal to its folder name, every `description` present, no nesting, no symlinks, largest tree 184 files (`hallmark`). It produces **196** Installation rows — Codex native, OpenCode compat, Cursor compat, Copilot compat — and Claude Code sees **none** of them.

The machine holds **84 skill directories in three sources**: those 49, plus 8 under `~/.codex/skills`, plus 27 under `~/.cursor/skills-cursor`. Two are not skills at all — `codex-primary-runtime` is empty and `canvas` has no `SKILL.md`. The descriptors as written produce **204 rows**; reading `.codex/skills` for Codex too, and `skills-cursor` for Cursor, would produce **239**. [ADR-0009](../adr/0009-vendor-managed-packs-are-not-sources.md) settles it the other way: only the user's 49 count, so the machine shows **196**.

## The dumps

Read-only. Secret values masked here and never printed.

### Claude Code — `~/.claude`

```
~/.claude/            4 files
  settings.json       {"theme":"auto"}
  cache/changelog.md
  backups/.claude.json.backup.1794930675745
  sessions/           empty
  .DS_Store
~/.claude.json        464 B — keys: firstStartTime, firstStartVersion, machineID,
                      userID, changelogLastFetched, migration flags; no `mcpServers`,
                      no `projects`
```

No `skills/`, no `plugins/`, no `agents/`, no `commands/`. Claude Code has been run (it wrote its own state) and sees zero skills and zero MCP servers.

### Codex — `~/.codex`

```
~/.codex/config.toml   3703 B
  [mcp_servers.node_repl]        command, args=[], env{NODE_REPL_*}, env_vars[names],
                                 startup_timeout_sec
  [mcp_servers.computer-use]     command, args=["mcp"], cwd=".", enabled=true
  [mcp_servers.context7]         type="http", url, http_headers{Authorization="Bearer …"}
  [plugins."<name>@<marketplace>"] enabled=true   ×12
  [marketplaces.openai-bundled | openai-primary-runtime]  source_type="local"
~/.codex/skills/        pdf/SKILL.md, .system/{6 skills + .codex-system-skills.marker},
                        codex-primary-runtime/  ← empty directory
~/.codex/plugins/cache/<marketplace>/<plugin>/<version>/.codex-plugin/plugin.json  ×16
                        marketplaces: openai-bundled, openai-curated-remote,
                        openai-primary-runtime
                        no root plugin.json, no mcp.json anywhere; 14 ship skills/
~/.agents/skills/       49 skills, 325 files, 1 .DS_Store at the root
```

`~/.codex` holds 6,866 files in total — sessions, sqlite, caches, `node_repl`. Every source the descriptor names is narrow, so the caps are not in play, but a codec that walked the root would be.

### OpenCode — `~/.config/opencode`

```
opencode.json                $schema, default_agent, plugins: [], instructions: [https URL],
                             permissions, agents, shell
  mcp.servers.chrome-devtools  type=local, command[]
  mcp.servers.open-meteo       type=local, command[]
  mcp.servers.context7         type=remote, url, oauth=false,
                               headers{CONTEXT7_API_KEY="{env:CONTEXT7_API_KEY}"}
  mcp.servers.notion           type=remote, url
opencode.json.backup-2026-10-20T13-33-30
service.json, cli.json, AGENTS.md, rules/{3}, commands/summarize.md
```

No `skills/` (deliberate — the ticket's third criterion), no `plugins/`, no `agent/`. One flat skill file would live at the skills root; there are none, so OpenCode's skill list comes entirely from `.agents/skills` via compat.

### Cursor — `~/.cursor`

Installed today from the `cursor` cask (3.31.11, `cursor` CLI linked at `/opt/homebrew/bin/cursor`), launched, and dumped twice — because the first dump was already out of date.

```
~/.cursor/             170 files at 21:51, 361 files at 21:58, 8.9 MB
  skills-cursor/       27 entries: 26 skills + canvas/ (no SKILL.md)
                       .kits/cursor-pages, .sync-manifest.json (per-skill lastSyncedAt)
  plugins/local/       empty          ← the descriptor's plugin source, present and empty
  agents/              empty
  computer-use-sidecar/Cursor Computer Use.app, installed.json
  extensions/anysphere.remote-ssh-1.1.19/
  projects/empty-window/mcps/{cursor-app-control,cursor-computer-use,cursor-ide-browser}/
                       bundled project-scope MCP descriptors, SERVER_METADATA.json each
  projects/empty-window/canvases/
  ai-tracking/ai-code-tracking.db
  argv.json, .gitignore
```

Three things a snapshot has to know. **The skills arrive after launch**: `skills-cursor` did not exist at 21:51 and held 27 entries seven minutes later, so a scan taken during Cursor's first run sees zero skills and is not lying — it is early. **The directory is not the one the documents name**: research line 13 and `adapters.md` line 227 say `~/.cursor/skills`, which still does not exist, while 26 real skills sit in `~/.cursor/skills-cursor`. And **it is app-managed**: `.sync-manifest.json` records when Cursor last synced each skill, so these are Cursor's own pack, not the user's.

No `mcp.json` and no `rules/` either. Read literally Cursor would have **84 skill rows** — 49 from `~/.agents/skills`, 8 from `~/.codex/skills`, 27 from `skills-cursor`, two of them Broken. [ADR-0009](../adr/0009-vendor-managed-packs-are-not-sources.md) leaves it with the 49 compat rows: `skills-cursor` and `~/.codex/skills` are vendor packs, not sources. Its **read path is still unverified**: nothing here proves Cursor lists what is in these directories, and `mcp.json` does not exist to read at all.

### Copilot — `~/.copilot`, VS Code

```
~/.copilot/installed-plugins/   empty
~/.copilot/ide/                 empty
~/.copilot/logs/                8 files (7 session logs + a lock)
~/.copilot/session-state/.session-operation-locks
~/Library/Application Support/Code/User/mcp.json   0 bytes
```

No `skills/`, no `mcp-config.json`, no `settings.json` — so no enablement lists either. Available, with zero installations of its own and 49 through compat.

### Outside the five

`~/.gemini` (Antigravity: `config/`, `antigravity/`) and `~/.qwen` (`agents/`, `commands/`, `extensions/`) also exist on this Mac. They are not one of the five agents the MVP reads, and are recorded here so that "every agent directory" means every one of the five rather than every tool on the machine.

## Line by line

`✔` confirmed on disk, `✘` contradicted, `–` not observable here.

| Research line                              | Claim                                                             | Machine                                                                | Match |
| ------------------------------------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------- | ----- |
| 11 Claude skills                           | `~/.claude/skills/<n>/SKILL.md`                                   | directory absent                                                       | –     |
| 11 Claude plugins                          | installed under `~/.claude/plugins/`                              | absent                                                                 | –     |
| 11 Claude MCP                              | `~/.claude.json` → `mcpServers`                                   | file present, no `mcpServers` key                                      | –     |
| 12 Codex skills                            | `~/.agents/skills` is the user scope                              | 49 skills, all `SKILL.md` dirs                                         | ✔     |
| 12 Codex plugins                           | `cache/<mkt>/<plugin>/<ver>/`, legacy `.codex-plugin/plugin.json` | 16 plugins, exactly that layout, only the legacy manifest              | ✔     |
| 12/35 Codex MCP                            | `[mcp_servers.<name>]`, no `type`, unknown keys ignored           | 3 entries; one carries `type="http"` and loads                         | ✔     |
| 32–35 Codex fields                         | `command`/`args`/`env`/`env_vars`/`cwd`; `enabled` default true   | `env` map and `env_vars` names in one entry, `cwd="."`, `enabled=true` | ✔     |
| 37 Codex plugin enable                     | `[plugins."name@mkt"] enabled` in `config.toml`                   | 12 such tables                                                         | ✔     |
| 34 Codex does not read `.claude/skills`    | —                                                                 | cannot observe without a fixture                                       | –     |
| 12 Cursor skills                           | `~/.cursor/skills`, compat `.claude`/`.codex`                     | `skills/` absent; `skills-cursor/` holds 27, undocumented              | ✘     |
| 13 Cursor MCP                              | `~/.cursor/mcp.json` → `mcpServers`                               | file not created by a first launch                                     | –     |
| 46 Cursor plugins                          | `~/.cursor/plugins/local`                                         | directory present, empty                                               | ✔     |
| 14 OpenCode skills                         | `~/.config/opencode/skills`, compat `.claude`/`.agents`           | native absent, 49 via compat                                           | ✔     |
| 14 OpenCode plugins                        | `plugins` array; `~/.config/opencode/plugins/`                    | `plugins: []`, directory absent                                        | ✔     |
| 14/57 OpenCode MCP                         | `mcp.servers.<name>`, `type` required; deprecated `mcp` shape     | 4 entries, current shape only, every entry typed                       | ✔     |
| 15 Copilot skills                          | `~/.copilot/skills`                                               | absent                                                                 | –     |
| 15 Copilot plugins                         | `~/.copilot/installed-plugins/<mkt>/<plugin>/`                    | directory present, empty                                               | –     |
| 15/64 Copilot MCP                          | `~/.copilot/mcp-config.json`; portable `mcpServers`               | file absent                                                            | –     |
| 65 Copilot user `mcp.json` (**uncertain**) | `~/Library/Application Support/Code/User/mcp.json`                | **the file exists at that path**, 0 bytes                              | ✔     |
| 15 Copilot VS Code `servers`               | `.vscode/mcp.json`                                                | not scanned (project scope)                                            | –     |

## Corrections

Five, each amending a document the plan calls normative — so each is an ADR by the plan's own rule (`plan.md` line 16), not an edit to `adapters.md`, `mcp.md` or `discovery.md` in passing.

1. **Cursor's bundled skills are in `skills-cursor`, not `skills`.** Research line 13 and `adapters.md` line 227 name `~/.cursor/skills`, which a first launch does not create; 26 real skills and one non-skill land in `~/.cursor/skills-cursor`, tracked by `.sync-manifest.json`. Decided in [ADR-0009](../adr/0009-vendor-managed-packs-are-not-sources.md): it does not become a source, because a source is a location the user writes to.
2. **Codex's plugin manifest is always the legacy path.** `adapters.md` line 225 gives `~/.codex/plugins/cache`, depth 3, `plugin.json` (legacy `.codex-plugin/plugin.json`). The depth is right — `depth` counts to the plugin directory, and `<marketplace>/<plugin>/<version>` is 3 levels down — but **0 of 16** cached plugins ship a root `plugin.json`; every one ships `.codex-plugin/plugin.json`. A codec that reads `plugin.json` first finds nothing at all. 14 of the 16 also ship `skills/`; none ships `mcp.json`. Corrected the first version of this census, which called the depth wrong: it is the manifest name that was. Decided in [ADR-0009](../adr/0009-vendor-managed-packs-are-not-sources.md).
3. **Codex has a second skills directory.** `~/.codex/skills` exists with `pdf`, `.system/` (6 skills plus `.codex-system-skills.marker`) and an **empty `codex-primary-runtime/`**. Research and descriptor give Codex `~/.agents/skills` only for the user scope. Out of scope for both, per [ADR-0009](../adr/0009-vendor-managed-packs-are-not-sources.md): it leaves Cursor's compat list too, so no agent reads a cache its owner does not treat as a source.
4. **`.DS_Store` is inside the trees.** `~/.agents/skills/.DS_Store`, `hallmark/.DS_Store`, and one in each agent root. If the tree hash and the file list include dotfiles, opening a skill in Finder writes `.DS_Store`, the hash changes and a Managed Installation becomes **Drifted with nobody having edited it**; `.DS_Store` also appears in the 100-file list. Neither `discovery.md` nor `adapters.md` says what is excluded, so the exclusion is the ADR — [ADR-0010](../adr/0010-finder-junk-is-not-part-of-a-skill.md), which excludes `.DS_Store` and `Thumbs.db` and nothing else.
5. **An empty config file is a real shape.** `~/Library/Application Support/Code/User/mcp.json` exists and is **0 bytes**. Read as zero entries and no problem; nothing in `mcp.md` or `adapters.md` says so, and the obvious implementation of "a file that fails to parse is a `parse-error`" turns VS Code's default file into a `kind-unavailable` problem whose only advice is to go and look at an empty file. Decided in [ADR-0011](../adr/0011-an-empty-config-file-is-an-empty-source.md): zero entries, no problem.

## What the files confirmed

No change needed; recorded because the fixture should copy these shapes rather than a cleaned-up version.

- **Codex tolerates `type` in a live file.** `mcp_servers.context7` carries `type = "http"` next to `url` and loads. Research line 35 and `mcp.md`'s test at line 201 both hold; `rawType` will show `"http"` for a field the file believes it is setting.
- **A literal secret lives in a real header.** `[mcp_servers.context7.http_headers] Authorization = "Bearer …"` is a plaintext token: exactly what `mcp.md` masks (`headers` values always, no key-name heuristics) and what the scrub set exists for (≥8 characters). It also **leaked into this census session**, because the masking here keyed on names rather than on field — the failure the document already warns about. The token needs rotating.
- **Claude Code's availability says nothing about its sources.** `~/.claude` holds the agent's own state while `~/.claude/skills` and `~/.claude/plugins` do not exist, so the app shows Claude Code available with none of the machine's 84 skill directories. That is `adapters.md` line 64 arriving in practice; the demo must not read "Claude Code installed" as "Claude Code has skills".
- **OpenCode's config directory holds near-misses.** `opencode.json.backup-2026-10-20T13-33-30` sits beside `opencode.json`, along with `service.json` and `cli.json`. The source must name `opencode.json` and `opencode.jsonc` exactly; a glob for `opencode.json*` reads a stale backup as a second, undeclared source. `opencode.jsonc` is absent, so the two-source ordering stays untested here.
- **Copilot's inferred user `mcp.json` path is right.** Research line 65 marked it uncertain; the file exists at that path, so the directories are confirmed even though it holds no servers. The uncertainty narrows from "wrong path" to "no servers configured".
- **The one cross-agent MCP match is `context7`** — Codex (http, literal bearer header) against OpenCode (remote, `{env:}` reference header). One name, two agents, one shown value and one reference, transports agreeing. Everything else is standalone: `node_repl` and `computer-use` only in Codex, `chrome-devtools`, `open-meteo` and `notion` only in OpenCode. Seven entries, six names. No masking collision to compare equal values — the fixture must supply that.
- **Cursor owns project-scope directories the MVP does not read.** `~/.cursor/projects/<window>/mcps/` holds bundled descriptors with a `SERVER_METADATA.json` each, plus `agents/`, `computer-use-sidecar/` and a 72 KB `ai-tracking/ai-code-tracking.db`. None is `mcp.json`, so the descriptor already skips them — recorded so that "read everything under `~/.cursor`" never becomes the plan.
- **Two directories on disk are not skills.** `codex-primary-runtime` (empty) and `canvas` (no `SKILL.md`) would both be `missing-manifest` Broken rows. Real evidence for the attention list, and the reason corrections 1 and 3 are not cosmetic.

## Verdict

**Three real agents.** Claude Code, Codex and OpenCode are all available, and the round-trip gate can name them. Codex is the only one whose skill source is populated by the user (`~/.agents/skills`); Claude Code's and OpenCode's are absent and the first install into each must create the directory — the `source-parent-absent` warning the spec already amended is not hypothetical, it is the normal path on this machine. Fixtures are still required for shadowing and drift, because the real home exhibits neither: three skill sources, none of them shadowing another, no duplicate names, and 49 of the 84 directories read by four agents at once.

**Cursor is installed, and its read path is still unverified.** 3.31.11 is in `/Applications` and `~/.cursor` exists with 27 entries under `skills-cursor`, so the R4 blocker is gone and the fourth reader is real. What is not proven is that Cursor lists what those directories hold, or that it reads `mcp.json` at all — the file does not exist yet. That proof is a real skill in a real directory and the agent showing it: M4's install, not a census. Until then the release gate names the three writable agents.

**Fixtures are still required.** Nothing on this machine produces a shadowed Installation, a Drift, or a malformed `SKILL.md` an agent wrote, and the cases above — empty file, hidden files, plugin depth, two non-skill directories — have no fixture yet. The census decides the demo environment; it does not replace the fixture home.
