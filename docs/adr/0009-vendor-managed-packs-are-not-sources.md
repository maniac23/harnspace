# Vendor-managed packs are not sources

Status: accepted

The [census](../research/agent-directories-census.md) found three populated skill directories on this Mac and only one of them is the user's. `~/.agents/skills` is the user's — 49 skills they installed. `~/.cursor/skills-cursor` holds 26 skills Cursor synced from its own catalogue, timestamped in `.sync-manifest.json`, and one directory that is not a skill at all (`canvas`). `~/.codex/skills` holds `pdf`, a `.system/` pack and an empty `codex-primary-runtime/` that came with plugins.

Reading them would make the inventory claim the user _has_ what a vendor shipped them: 43 extra rows, two of them `missing-manifest` Broken, one Broken entry on the attention list that the user cannot fix because it is a cache. The product promise is "what do I actually have", and a skill the user did not put there and cannot maintain is not that.

So a **Source is a location a user writes resources into**. A pack an agent syncs from its own catalogue is inventory the agent owns, and it is already visible as a Plugin — the bundle is the row, not its contents. Cursor's native skill source stays `~/.cursor/skills`, which a first launch does not create; `skills-cursor` is not read, and `~/.codex/skills` leaves Cursor's compatibility list, because Cursor and Codex must agree about one directory rather than disagree by adapter.

**Falsifier.** If M4's install shows Cursor listing a `skills-cursor` entry the user did not install, this ADR is wrong: that directory is a user-facing source, Cursor reads it, and hiding 26 skills the agent shows is worse than showing a vendor's. Reopen it then, with the observation.

## Considered options

- **Read every directory that contains a `SKILL.md`.** The literal reading of "find my skills", and 43 more rows now. Rejected: it inventories vendor packs as the user's own, adds two Broken rows nobody can fix, and makes a plugin install look like a skill to maintain by hand.
- **Read Cursor's pack but not Codex's.** Rejected: they are the same artifact — synced by the agent, tracked by the agent, overwritten by the agent — and the only difference is which one the census noticed first.
- **Treat packs as Sources but hide them behind a toggle.** A second filter over the same list, and a preference that changes what "you have" means. Not foreclosed past the MVP, but it is a scope change, not a descriptor one.

## Consequences

- This machine yields **196** skill Installation rows, not 239: 49 each for Codex, OpenCode, Cursor and Copilot, and none for Claude Code. No Broken rows come from real data.
- `adapters.md`'s Cursor row drops `~/.codex/skills` from its compatibility list, so no agent reads a directory the agent it belongs to does not read.
- A user who edits a file under `skills-cursor` sees no row for it. That is the cost, and it is the falsifier above.
- Plugin-delivered skills are only visible as their plugin, in every agent, which is the rule the matrix already applied to Claude Code and Copilot.
- The same amendment corrects the Codex plugin manifest name: `depth` counts to the plugin directory, which is `cache/<marketplace>/<plugin>/<version>` and correctly 3, but **all 16** cached plugins ship `.codex-plugin/plugin.json` and **none** ships a root `plugin.json`. A fact from the census, not a decision; left as written, a codec reading `plugin.json` first finds nothing.
