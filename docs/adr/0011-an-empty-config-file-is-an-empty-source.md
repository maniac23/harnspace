# An empty config file is an empty source

Status: accepted

`~/Library/Application Support/Code/User/mcp.json` exists on this Mac and is **0 bytes**. VS Code creates the file before it has servers to put in it, and the user may leave it that way forever.

[`adapters.md`](../architecture/adapters.md) maps `parse-error` on a file-shaped source to `kind-unavailable`, which is right for a file with content that does not parse — a truncated `config.toml` is a real problem the user must see. Applied to zero bytes it puts a permanent problem on the Dashboard whose advice, once followed, is to look at an empty file.

A file with no content declares no entries. That is **zero entries and no problem**, which is the same result as an absent source — except the source is present, so it is not absent; the distinction that matters is that neither is an error.

`parse-error` keeps its meaning: content that is present and does not parse. Whitespace-only counts as empty. A JSONC file containing only comments parses to no entries and needs no special case.

## Considered options

- **Report it as `kind-unavailable`.** Honest about the file being unreadable-as-config, and it turns a default VS Code file into an error the user did not cause and cannot resolve.
- **Treat it as an absent source.** Produces the same output, and it means the "absent" signal stops distinguishing "no file" from "empty file" — a distinction the source model deliberately keeps, because a preview and a Reveal target both need the path.
- **Prescribe the file's contents.** Writing an empty `mcp.json` back with `{}` would fix VS Code's file to satisfy our parser. The MVP writes no MCP configuration at all; this is out of scope before it is wrong.

## Consequences

- A zero-byte or whitespace-only file yields no entries, no problem, and keeps its source status `read` rather than `unavailable`.
- A corrupt file still yields `kind-unavailable` with `parse-error`, which is now unambiguous: the file had something in it.
- `mcp.md` states the rule where it already states "No entry is invented", so an agent with an empty file shows as configured-and-empty rather than missing — the same treatment a valid `{"mcpServers": {}}` already gets.
