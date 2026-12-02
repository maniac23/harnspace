# Manual round-trip release checklist

The one release gate no automation replaces (`scope.md`, Round-trip; `plan.md`, M6). For each writable agent: install one fixture skill through the packaged app, make the real agent list it with its own command, remove it through the app, restore it from the Backup the removal took, and make the agent list it again. First measured 2026-11-23 on a working tree at `3b4715b`; re-walked 2026-11-23 on the packaged build at `76f9762`, after the sidebar in #66 landed.

This is a checklist, not a test suite. The write path, the Backup and the restore are already covered by `pnpm check` against fixture homes; this is the only place they are exercised against the real agents that read the real directories.

## What a pass means

- The packaged app's install, remove and restore reach the real agent directories, not a fixture.
- The real agent, not Harnspace, reports the skill: every confirmation below is the agent's own listing.
- The Backup a removal takes is complete enough to put the Installation back, and a restored Installation returns to Managed.
- Claude Code, Codex and OpenCode pass. Cursor is read-only and is recorded as unverified; see [Cursor](#cursor-read-path-unverified).

## Preconditions

|          |                                                                                                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Build    | The packaged app under test. `pnpm build:dir` produces `dist/mac-arm64/Harnspace.app`; this run used app version `0.0.0`, Electron 45.3.3, `isPackaged: true` on macOS 27.2.1. |
| Home     | The real home (`/Users/<you>`), so the agents see the writes. Do not set `HARNSPACE_HOME`.                                                                                     |
| App data | A throwaway directory, so the gate never opens your own index, settings or Backups.                                                                                            |
| Tools    | `jq`. Claude Code 2.1.323, Codex CLI 0.171.0-alpha.13 (inside ChatGPT.app) and OpenCode 2.4.0 were used for this run; a missing agent is a precondition failure, not a skip.   |
| Fixture  | One folder with one `SKILL.md`, created below. Its name is unique and its description says it is safe to delete.                                                               |

**Navigation.** Walked on the packaged build at `76f9762`, where #66 is closed: the sidebar reaches Dashboard, Skills, Settings → Backups, and a toolbar link returns to Settings. The one harness input was the folder picker, answered by returning `/tmp/harnspace-roundtrip/harnspace-roundtrip` through Electron's dialog seam because this host has not granted Accessibility keystrokes to `osascript`; the picker itself is native and choosing that folder is the only value supplied. Every other step — preview, install, remove, restore and the Backups list — was clicked in the packaged app, so a person can complete the checklist on this build.

### Create the fixture

```sh
rm -rf /tmp/harnspace-roundtrip
mkdir -p /tmp/harnspace-roundtrip/harnspace-roundtrip
cat > /tmp/harnspace-roundtrip/harnspace-roundtrip/SKILL.md <<'EOF'
---
name: harnspace-roundtrip
description: Release-gate fixture. Installed, confirmed, removed and restored by hand; safe to delete.
---

# Harnspace round-trip

This skill exists only to prove the write path end to end.
EOF
```

### Launch with a throwaway data directory

```sh
export HARNSPACE_DATA_DIR="$(mktemp -d -t harnspace-roundtrip)"
"dist/mac-arm64/Harnspace.app/Contents/MacOS/Harnspace"
```

Keep the terminal open: the app inherits the variable from it. Skip every Setup step, or complete it; the gate starts on the Dashboard either way.

Check the three targets are free before you start:

```sh
for path in \
  ~/.claude/skills/harnspace-roundtrip \
  ~/.agents/skills/harnspace-roundtrip \
  ~/.config/opencode/skills/harnspace-roundtrip
do
  test ! -e "$path" || echo "occupied: $path"
done
```

If a line is printed, stop. That name belongs to something else; do not delete it to make room.

## The round trip

Repeat these four steps for each writable agent. The only thing that changes is the agent chosen in the preview and the confirmation command.

1. **Install.** `Skills` → `Install skill…` → choose the agent → in the folder picker choose `/tmp/harnspace-roundtrip/harnspace-roundtrip` → read the preview: the skill name, the target path, the file count and the target's status as of the last scan. If the agent's skills directory does not exist yet, the preview says it will be created; that is the expected `source-parent-absent` path, not a reason to stop. Then `Install`. The sheet shows the write path's own steps and closes itself when the scan that follows the write arrives. The new Installation is **Managed**, and only appears after the scan, not from the write's own reply.
2. **Confirm with the agent.** Run the agent's own command from [Commands per writable agent](#commands-per-writable-agent). The agent must report the skill. If it does not, stop and open an issue: the app wrote something the agent cannot see.
3. **Remove.** Open `Skills` → `harnspace-roundtrip` → the agent's Installation row → `⋯` → `Remove…`. Read the preview: every path to be deleted, who created them, and every other agent that reads the folder. The confirm button reads `Remove`, or `Remove anyway` when other readers exist; either is the explicit confirm. `Settings → Backups` then lists the remove Backup.
4. **Confirm the removal, then restore.** Run the same agent command; it must now report nothing for the target. Then `Settings → Backups` → the remove Backup for that agent → `Restore…` → read the preview: every path recreated and every path replaced → `Restore`. The Installation returns to **Managed**, not Drifted, and a Backup of the state before the restore is added.

The two shared targets make the reader list consequential: `~/.claude/skills` is read by OpenCode, Cursor and Copilot in VS Code as a compatibility source, and `~/.agents/skills` is read by Codex, OpenCode, Cursor and Copilot. Seeing those names in the remove preview is expected. OpenCode's own `~/.config/opencode/skills` has no other reader.

## Commands per writable agent

Each command is the agent's own report, not a filesystem check run by Harnspace. Exit 0 means the skill is present; exit 1 with no output means it is absent. The install confirmation is the guard: it proves the command works while the skill is present, so a later empty result cannot be a broken agent CLI.

The install, remove and restore themselves are app actions, not shell commands: the point of the gate is the packaged app's write path, and the packaged app has no write CLI. The shell command is how the real agent confirms each of the three states; run the same one after install, after remove and after restore.

### Claude Code

Target: `~/.claude/skills/harnspace-roundtrip`.

```sh
claude -p --verbose --output-format stream-json --max-budget-usd 0.01 '.' 2>/dev/null \
  | head -1 \
  | jq -r '.skills[]?' \
  | grep -Fx harnspace-roundtrip
```

Expected after install and after restore: `harnspace-roundtrip`. Expected after remove: no output. The first line is Claude Code's `system:init` event, whose `skills` array is the list the session loaded. It starts one throwaway turn; the budget caps it, and closing the pipe after the first event ends the process. The array holds names, not paths, so the unique fixture name is the proof; a second skill of the same name would make this command say present even after the target is gone, and that is a stop condition, not a pass.

### Codex

Target: `~/.agents/skills/harnspace-roundtrip`.

```sh
CODEX="/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"
"$CODEX" debug prompt-input 2>/dev/null \
  | jq -r '[.[] | .content[]?.text // empty] | join("\n")' \
  | grep -E '^- harnspace-roundtrip:'
```

Expected after install and after restore: the `- harnspace-roundtrip: … (file: …)` line. Expected after remove: no output. `codex debug prompt-input` prints the model-visible input, which is where Codex's available-skills list lives; if `codex` is on your `PATH`, use `codex debug prompt-input` instead of the absolute path. Codex's only user skill source is `~/.agents/skills` (the vendor pack under `~/.codex/skills` is not a source), so the unique name is enough; a second user skill of the same name would make this command say present after the target is gone, and that is a stop condition.

### OpenCode

Target: `~/.config/opencode/skills/harnspace-roundtrip`.

```sh
opencode api GET /api/skill 2>/dev/null \
  | jq -r '.data[] | select(.name == "harnspace-roundtrip") | .path' \
  | grep -Fx "$HOME/.config/opencode/skills/harnspace-roundtrip/SKILL.md"
```

Expected after install and after restore: the absolute native path. Expected after remove: no output. The path matters: OpenCode also reads `~/.claude/skills` and `~/.agents/skills` as compatibility sources, so a copy left by another agent's round trip is still listed by name. Only the native path proves OpenCode's own Installation.

The background server notices a new or removed skill a second or two after the files change. If the command is empty right after the write, wait and run it again. Do not run `opencode reload` as part of the confirmation: it clears the list until the watcher settles, which makes the next check lie.

## Evidence

Run 2026-11-23, re-walked in-app on the packaged build at `76f9762` (app version `0.0.0`, Electron 45.3.3, `isPackaged: true`). The home was the real one, app data went to a throwaway directory, and each agent was installed, confirmed, removed, confirmed, restored and confirmed in that order. All nine writes committed; each round trip left three Backups (install, remove, restore).

The command names, paths and captured output below are shown under the product's current names. This run predates the rename, so its literal fixture name and bundle path used the earlier identity; nothing else about the run changed.

The confirmation commands' captured output:

```text
Claude Code  harnspace-roundtrip
Codex        - harnspace-roundtrip: Release-gate fixture. Installed, confirmed, removed and restored by hand; safe to delete. (file: r1/harnspace-roundtrip/SKILL.md)
OpenCode     /Users/maniac/.config/opencode/skills/harnspace-roundtrip/SKILL.md
```

After each removal the same commands printed nothing and exited 1. OpenCode needed a second check about two seconds later after install, remove and restore: its server notices the file change after the write, exactly as its watch note says.

| Agent       | Version          | Install | Confirm after install   | Remove | Confirm after remove | Restore | Confirm after restore   |
| ----------- | ---------------- | ------- | ----------------------- | ------ | -------------------- | ------- | ----------------------- |
| Claude Code | 2.1.323          | Managed | `harnspace-roundtrip`   | absent | empty, exit 1        | Managed | `harnspace-roundtrip`   |
| Codex       | 0.171.0-alpha.13 | Managed | `- harnspace-roundtrip` | absent | empty, exit 1        | Managed | `- harnspace-roundtrip` |
| OpenCode    | 2.4.0            | Managed | native `SKILL.md` path  | absent | empty, exit 1        | Managed | native `SKILL.md` path  |
| Cursor      | 3.31.15          | —       | unverified              | —      | —                    | —       | unverified              |

After the last restore the fixture was removed from all three targets and the throwaway data directory and fixture folder were deleted, so the machine was left as it was found.

## Cursor: read path unverified

Cursor's adapter is read-only, so there is no install, remove or restore to run. Its read path is also unproven: no command reports what Cursor loads, `~/.cursor/mcp.json` does not exist, and the skills under `~/.cursor/skills-cursor` are a vendor-managed pack rather than a user source ([ADR-0009](../adr/0009-vendor-managed-packs-are-not-sources.md), [census](../research/agent-directories-census.md)). It is recorded as unverified rather than as a pass or a failure. Copilot in VS Code is read-only on the same terms and is outside this gate.

## If a step deviates

Stop. Do not edit this checklist to match the failure and do not leave a note in place of a ticket. Open an issue with:

- the agent, the step and the target path;
- the exact command and its output, including the exit status;
- the app's status for the Installation before and after the step;
- the tail of the app's log under `$HARNSPACE_DATA_DIR/logs/main.log`.

Then re-run the gate on a build that includes the fix. A round trip that needs a manual repair is not a pass.

## Cleanup

The gate ends with the fixture restored in all three agents. Quit the app, then remove the fixture from each target and delete the throwaway directories:

```sh
rm -rf ~/.claude/skills/harnspace-roundtrip \
       ~/.agents/skills/harnspace-roundtrip \
       ~/.config/opencode/skills/harnspace-roundtrip
rm -rf "$HARNSPACE_DATA_DIR" /tmp/harnspace-roundtrip
```

The paths are named for the fixture; do not broaden the removal. The Backups live inside `$HARNSPACE_DATA_DIR`, so deleting it discards them with the rest of the throwaway run.
