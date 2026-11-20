# Agent resource formats on macOS

Where Claude Code, Codex CLI, Cursor, OpenCode, and GitHub Copilot keep skills, plugins, and MCP configuration, and which formats they use.

Verified **2026-11-10** against vendor documentation (sources at the end), with every agent's MCP schema re-verified **2026-11-17** against shipped source and live config files. Treat it as a starting point, not gospel: re-verify any path or schema at the moment you implement against it. Items marked **uncertain** were not confirmed in official docs.

## Paths and formats

|                       | Skills: user / project                                                                                                                                             | Skill unit + frontmatter                                                                                                                                                                                                                                                                                           | Plugins                                                                                                                                                                                                                                                                  | MCP config (user / project)                                                                                                                     | MCP format   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| **Claude Code**       | `~/.claude/skills/<n>/SKILL.md` / `.claude/skills/<n>/SKILL.md` (also enterprise managed dir, `--add-dir` dirs, plugins)                                           | Directory + `SKILL.md`. All fields optional: `name`, `description`, `when_to_use`, `allowed-tools`, `disallowed-tools`, `disable-model-invocation`, `user-invocable`, `argument-hint`, `arguments`, `model`, `effort`, `context: fork`, `agent`, `hooks`, `paths`, `shell`, `metadata`, `license`, `compatibility` | Yes. `.claude-plugin/plugin.json`; marketplace = `.claude-plugin/marketplace.json`; installed under `~/.claude/plugins/`                                                                                                                                                 | `~/.claude.json` (user scope, and local scope under `projects["/abs/path"].mcpServers`) / `.mcp.json` at repo root                              | JSON         |
| **Codex CLI**         | `~/.agents/skills` / `$CWD/.agents/skills`, parents up to repo root, `$REPO_ROOT/.agents/skills`; admin `/etc/codex/skills`                                        | Directory + `SKILL.md`; `name` + `description` required. Optional `scripts/`, `references/`, `assets/`, `agents/openai.yaml`                                                                                                                                                                                       | Yes. Root `plugin.json` (Agent Plugins schema) + `skills/`, `mcp.json`; legacy `.codex-plugin/plugin.json`; marketplaces at `~/.agents/plugins/marketplace.json` and `$REPO_ROOT/.agents/plugins/marketplace.json`; cache `~/.codex/plugins/cache/<mkt>/<plugin>/<ver>/` | `~/.codex/config.toml` / `.codex/config.toml` (trusted projects only); system `/etc/codex/config.toml`                                          | TOML         |
| **Cursor**            | `~/.cursor/skills`, `~/.agents/skills` / `.cursor/skills`, `.agents/skills`; compat reads `.claude/skills`, `.codex/skills`, `~/.claude/skills`, `~/.codex/skills` | Directory + `SKILL.md`; `name` (must match folder) + `description` required; `paths`, `disable-model-invocation`, `icon`, `color`, `metadata`. Recursive discovery; nested project skills auto-scope to their subtree                                                                                              | Yes. Agent Plugins (root `plugin.json`) or Cursor Plugins (`.cursor-plugin/plugin.json`, adds rules/agents/commands/hooks); dev dir `~/.cursor/plugins/local`; marketplace + team marketplaces                                                                           | `~/.cursor/mcp.json` / `.cursor/mcp.json`                                                                                                       | JSON         |
| **OpenCode**          | `~/.config/opencode/skills` / `.opencode/skills`; compat `~/.claude/skills`, `~/.agents/skills`, `.claude/skills`, `.agents/skills`                                | Either flat `<id>.md` at source root **or** `<dir>/SKILL.md` (nested, up to 6 levels). `name` (display only), `description`, `metadata.opencode/autoinvoke`, `disable-model-invocation`                                                                                                                            | Yes, but JS/TS modules (npm pkg or local dir), not a skill bundle. `plugins` array; `~/.config/opencode/plugins/`, `.opencode/plugins/`                                                                                                                                  | `~/.config/opencode/opencode.json(c)` / `opencode.json(c)` or `.opencode/opencode.json(c)`; system `/Library/Application Support/opencode`      | JSON / JSONC |
| **Copilot (VS Code)** | `~/.copilot/skills` / `.github/skills`; local harness also reads `.claude/skills`, `.agents/skills`, `~/.claude/skills`, `~/.agents/skills`                        | Directory + `SKILL.md`; `name` (required, lowercase, = folder, ≤64) + `description` (required, ≤1024); `argument-hint`, `user-invocable`, `disable-model-invocation`, `context: fork`                                                                                                                              | Yes. `plugin.json`; Copilot CLI installs to `~/.copilot/installed-plugins/<marketplace>/<plugin>/`; marketplaces via `chat.plugins.marketplaces`                                                                                                                         | VS Code format `.vscode/mcp.json` (key `servers`) + user-profile `mcp.json`; portable `.mcp.json` (`mcpServers`) + `~/.copilot/mcp-config.json` | JSON         |

## Per-agent notes

### Claude Code

- Precedence: enterprise > personal > project; a skill beats a same-named `.claude/commands/*.md` file; plugin skills are namespaced `/plugin:skill` so both load. Nested monorepo skills both load (`/apps/web:deploy`).
- Commands merged into skills; `.claude/commands/` still works.
- Plugins: `/plugin install name@marketplace`, `claude plugin disable/enable`; three install scopes (user/project/local).
- MCP: `claude mcp add [--transport http|sse|stdio] [--scope local|project|user]`, `add-json`, `remove`, `list`, `get`, `login/logout`, `reset-project-choices`.
- stdio: `{"command","args","env"}`; remote: `{"type":"http","url","headers"}`. Transports: `stdio`, `http` (`streamable-http` alias), `sse`, `ws`, `sdk` (SDK hosts only). `url` without `type` is an error. No `cwd` field. Enablement is not per entry: `~/.claude.json` keeps `projects["/abs"].disabledMcpServers` and `enabledMcpServers` name lists instead.
- Secrets: `${VAR}` and `${VAR:-default}` interpolation; `headersHelper` for dynamic tokens; OAuth tokens stored per endpoint. No separate secrets store.
- Quirks: skills hot-reload (watches `~/.claude/skills`, project `.claude/skills`); a new top-level skills dir needs `/reload-skills`; plugin `hooks/`, `.mcp.json`, `agents/` need `/reload-plugins`. `.mcp.json` requires interactive approval; `~/.claude.json` is rewritten by the CLI (clobber risk for external editors). Settings are `.json`; JSONC not documented (**uncertain**).
- Other: `CLAUDE.md` (`~/.claude/CLAUDE.md`, `.claude/CLAUDE.md`, root), `.claude/rules`, `~/.claude/agents`, `.claude/agents`, hooks in `settings.json`, output styles, `settings.json` / `.claude/settings.json` / `.claude/settings.local.json`.

### Codex CLI

- Scopes: `REPO` (cwd → repo root), `USER` `~/.agents/skills`, `ADMIN` `/etc/codex/skills`, `SYSTEM` bundled. Symlinked folders followed.
- Collisions: **no merge and no override** — both appear in the selector. Disable via `[[skills.config]] path=… enabled=false` (or `name=`), or `[skills.bundled] enabled=false`.
- Does **not** read `.claude/skills`; `.agents/skills` is its canonical dir (Claude-compat only via plugins/marketplaces).
- MCP: `[mcp_servers.<name>]` with `command`/`args`/`env`/`env_vars`/`cwd` (stdio) or `url`/`bearer_token_env_var`/`http_headers`/`env_http_headers`/`http_headers_helper`/`auth` (streamable HTTP). No SSE documented. `enabled` defaults to `true`. There is no `type` field and unknown keys are ignored, but contradictory combinations — `command` with `url`, `url` with `args`/`env`/`cwd`, the removed `bearer_token` — are hard errors for the whole file. `env_vars` elements are a name or `{name, source}`; `env_http_headers` maps a header to an **env var name**, not a value.
- CLI: `codex mcp add <name> -- <cmd>`, `codex mcp add <name> --url …`, `codex mcp login/logout`; `codex plugin marketplace add|list|upgrade|remove`. Removal command (`codex mcp remove`) not confirmed — **uncertain**.
- Plugin enable state: `[plugins."name@marketplace"] enabled = true` in `config.toml`.
- Quirks: config precedence = CLI flags > project `.codex/config.toml` (root→cwd) > profile > `~/.codex/config.toml` > cloud-managed > `/etc/codex/config.toml` > defaults. Restart required after config edits. `codex mcp add` writes `config.toml` itself (clobber risk; whether comments survive an external rewrite is unverified).
- Other: `AGENTS.md` (repo root + nested, plus `~/.codex/AGENTS.md`), subagents, hooks, rules, profiles.

### Cursor

- Skills discovered from 4 native dirs + 4 compatibility dirs; recursive; category folders are organisational only.
- Collision precedence between user and project skills is not documented — **uncertain**. Commands do have a documented-by-support order (community): team < project `.claude/commands` < project `.cursor/commands` < `~/.claude/commands` < `~/.cursor/commands`.
- Rules are separate: `.cursor/rules/**/*.mdc` (frontmatter `description`/`globs`/`alwaysApply`), User Rules (cloud, not a file), Team Rules, plus `AGENTS.md`. Precedence: Team → Project → User.
- Plugins: two formats — portable Agent Plugins (root `plugin.json`) and Cursor Plugins (`.cursor-plugin/plugin.json`, supports rules/agents/commands/hooks/variables). Marketplace + team marketplaces; `~/.cursor/plugins/local` for dev.
- MCP: `mcpServers` map; stdio `{command,args,env,envFile}`, remote `{url,headers,auth:{CLIENT_ID,CLIENT_SECRET,scopes}}`. Transports: stdio, SSE, Streamable HTTP. The IDE ignores `type` and routes on whether `command` or `url` is present; `cursor-agent` accepts only `stdio`/`http`/`sse` and drops the whole file on any other value. No per-entry enable flag — the toggle lives in Customize, not in `mcp.json`.
- Interpolation: `${env:NAME}`, `${userHome}`, `${workspaceFolder}`, `${workspaceFolderBasename}`, `${pathSeparator}`, `${/}`.
- No `cursor mcp add` CLI documented; install via the Customize UI, the `vscode.cursor.mcp.registerServer()` extension API, or a `cursor://` deeplink.
- Quirks: restart or **Developer: Reload Window** after plugin changes; docs' JSON examples contain `//` comments — JSONC tolerance **uncertain**; Customize toggles rewrite `mcp.json`.

### OpenCode

- The only agent here that accepts **either** flat `.md` skills or nested `SKILL.md`, and the widest compat reader (`.claude` + `.agents`).
- Precedence (low→high): built-in → `.claude/skills` → `.agents/skills` → `~/.config/opencode/skills` → project `.opencode/skills` → explicit `skills` array. Later source wins by id.
- Ids are path-derived and case-sensitive; frontmatter `name` is only a label.
- MCP: `mcp.servers.<name>`; local `{type:"local",command:[…],environment:{},cwd,disabled}`; remote `{type:"remote",url,headers,oauth,disabled}`. Transports: stdio, Streamable HTTP (no SSE). `type` is required. A deprecated shape puts entries directly under `mcp` and carries `enabled` where the current shape carries `disabled`; both shapes are still parsed.
- Interpolation: `{env:VAR}` and `{file:path}`. Missing var → empty string.
- CLI: `opencode mcp add [--global] [--url … | -- cmd]`, `mcp auth/logout/list`. **No remove command** — docs say delete the entry from config.
- Quirks: JSONC + `$schema` validation supported; higher-precedence config **replaces the whole server object**; config changes reload automatically, plugins mostly hot-reload, unwatched local plugin deps may need `opencode service restart`.

### Copilot in VS Code

- Two schemas matter: VS Code format (`.vscode/mcp.json`, `servers`) and portable Copilot format (`.mcp.json` / `~/.copilot/mcp-config.json`, `mcpServers`). The Copilot harness reads the portable one; VS Code forwards eligible servers from the other (rejecting `${input:…}`). The VS Code `servers` format is deprecated with removal expected February 2027. Portable `type` is optional and accepts `local` as well as `stdio`, with `http`/`streamable-http` and `sse`; enablement lives in `~/.copilot/settings.json` as `disabledMcpServers`/`enabledMcpServers`, not in the entry. Portable local entries also require `tools` (`["*"]` or names), which has no analogue in the other four agents.
- Exact macOS user-profile `mcp.json` path is not printed in the docs; the standard VS Code location `~/Library/Application Support/Code/User/mcp.json` is **inferred — uncertain**.
- Env refs: `${env:NAME}` in VS Code format; `${NAME}` / `${NAME:-default}` in portable. `${input:…}` prompts are stored in VS Code SecretStorage and are **not** available to the Copilot harness.
- Transports: VS Code format stdio/http/sse; portable stdio/http only. OAuth supported (`oauth.clientId`; secret via CodeLens into secret storage).
- CLI: `code --add-mcp '{"name":…,"type":"stdio","command":…}'` writes the user-profile config; palette commands `MCP: Add Server`, `MCP: List Servers`.
- Skills: no override — duplicates in different locations both appear; marketplace installs never overwrite an existing skill.
- Quirks: the MCP configuration form writes values back to the file and preserves unknown properties ("Other Properties"). Discovery can auto-import Cursor / Claude Desktop / Copilot CLI MCP configs (`chat.mcp.discovery.enabled`).
- Other: `.github/copilot-instructions.md`, `AGENTS.md`, `.github/instructions/**/*.instructions.md` (`applyTo`), `~/.copilot/copilot-instructions.md`, `~/.copilot/instructions/`; prompt files `.github/prompts/*.prompt.md`; custom agents `.github/agents/*.agent.md`, `~/.copilot/agents`; hooks.

## Cross-cutting: is there a standard?

Yes — three overlapping ones, converging fast.

1. **Agent Skills** (`agentskills.io`) is the clear winner: all five load a directory with `SKILL.md` + YAML frontmatter, `name` and `description` required, progressive disclosure. Frontmatter beyond that diverges: Claude Code and Copilot share `user-invocable`, `disable-model-invocation`, `context: fork`; Cursor and Claude share `paths`; Codex adds `agents/openai.yaml`. **Only the skill format is standard, not the location** — `.claude/skills`, `.agents/skills`, `.github/skills`, `.cursor/skills`, `.opencode/skills` all coexist. `.agents/skills` is emerging as the vendor-neutral one (Codex native; read by Cursor, OpenCode, Copilot's local harness).
2. **`AGENTS.md`** is the shared instruction file (Codex native; Cursor, OpenCode, Copilot read it; Claude Code prefers `CLAUDE.md` and does not read `AGENTS.md` natively).
3. **MCP**: the `{"mcpServers": {name: {command,args,env} | {url,headers}}}` JSON shape is de facto (Claude, Cursor, Copilot portable, plugin `mcp.json`). Codex is the outlier (TOML, `[mcp_servers.x]`); OpenCode a partial outlier (`mcp.servers`, `type: local|remote`, `{env:}` braces). Interpolation syntax is not standardised: `${env:}` (Cursor, Copilot VS Code), `${VAR}` (Claude, Copilot portable), `{env:}` (OpenCode).
4. **Agent Plugins** (`agent-plugins.org`) is the newest shared layer: Cursor and Codex both accept a root `plugin.json` with `skills/` + `mcp.json`; Cursor also supports its own `.cursor-plugin/plugin.json`; Codex keeps `.codex-plugin/plugin.json` as compat. Claude Code's `.claude-plugin/plugin.json` is close but not spec-identical. OpenCode has no bundle concept at all.

**Closest pairs:** Claude Code ↔ Copilot in VS Code (Copilot's local harness reads `.claude/skills`, `.claude/agents`, `.claude/rules`, `CLAUDE.md`; identical frontmatter vocabulary; both use JSON `mcpServers`). Cursor and OpenCode are the most permissive readers — each reads the others' and Claude's/Codex's directories, so writing to `.claude/skills` + `.agents/skills` covers four of five agents. Codex is the most isolated (`.agents/skills` + TOML only); Claude Code is the least compatible reader (no `.agents/skills`, no `AGENTS.md`).

## Sources

- Claude Code skills — https://code.claude.com/docs/en/skills
- Claude Code MCP — https://code.claude.com/docs/en/mcp
- Claude Code plugins — https://code.claude.com/docs/en/plugins/overview
- Claude Code settings — https://code.claude.com/docs/en/settings
- Codex skills — https://developers.openai.com/codex/skills
- Codex MCP — https://developers.openai.com/codex/extend/mcp
- Codex config basics and precedence — https://developers.openai.com/codex/config-file/config-basic
- Codex plugin packaging — https://developers.openai.com/plugins/build/plugins
- Cursor skills — https://cursor.com/docs/skills
- Cursor rules — https://cursor.com/docs/rules
- Cursor MCP — https://cursor.com/docs/mcp
- Cursor plugins — https://cursor.com/docs/plugins
- Cursor commands (beta) — https://cursor.com/docs/context/commands
- Cursor hooks — https://cursor.com/docs/hooks
- OpenCode skills — https://opencode.ai/docs/skills
- OpenCode MCP — https://opencode.ai/docs/mcp-servers
- OpenCode config — https://opencode.ai/docs/config
- OpenCode plugins — https://opencode.ai/docs/plugins
- OpenCode agents — https://opencode.ai/docs/agents
- VS Code agent skills — https://code.visualstudio.com/docs/agent-customization/agent-skills
- VS Code MCP reference — https://code.visualstudio.com/docs/agents/reference/mcp-configuration
- VS Code custom instructions — https://code.visualstudio.com/docs/agents/reference/custom-instructions-reference
- VS Code custom agent file reference — https://code.visualstudio.com/docs/agents/reference/custom-agent-file-reference
- VS Code agent plugins — https://code.visualstudio.com/docs/agent-customization/agent-plugins
- Agent Skills standard — https://agentskills.io/specification
- Agent Plugins standard — https://agent-plugins.org

## Superseded in part on 2026-11-20

This document was written from vendor documentation. On 2026-11-20 it was held against a real home directory for the first time, and five things above are wrong or missing: Cursor's bundled skills live in `~/.cursor/skills-cursor`, not `~/.cursor/skills`; Codex's plugin manifest sits five levels below `~/.codex/plugins/cache`, not three; `~/.codex/skills` is a Codex skills directory this document does not list; `.DS_Store` is inside real skill trees; and an empty config file is a shape that exists. The evidence, the dump and the reasoning are in [`agent-directories-census.md`](agent-directories-census.md) — kept there rather than here so the line numbers this document's citations depend on do not move.
