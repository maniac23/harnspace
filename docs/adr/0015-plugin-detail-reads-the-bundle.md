# A plugin's detail is read from its bundle

Status: accepted

The Plugins section is a split view: the list is one row per bundle, and the detail prints what the bundle contains, when it last changed and a manifest preview ([`plugins-ux.md`](../product/plugins-ux.md)). Today a plugin resource carries only its manifest's name, version and description. The renderer cannot read the filesystem, and [`ipc.md`](ipc.md) refuses a per-screen query channel, so those facts have nowhere to come from unless the scan produces them. This is [ADR-0012](0012-scan-carries-detail-facts.md)'s rule again: the scan carries what the detail has to print.

So a plugin resource whose manifest was read carries a `bundle`:

```ts
type PluginBundle = {
  /** The bundle's own content, not its manifest's claims. */
  contents: {
    skills: number
    commands: number
    agents: number // subagents: the bundle's agents/ entries
    hooks: number
    mcpServers: number
  }
  /** Newest mtime among the files the walk read, ISO 8601. */
  modifiedAt: string
}
```

`skills`, `commands` and `agents` count immediate entries in the bundle's folders of those names. `hooks` counts the entries in `hooks/hooks.json`'s `hooks` object. `mcpServers` counts the entries in the bundle's root `mcp.json` or `.mcp.json`, read with the same MCP rules as [`mcp.md`](mcp.md). A folder or file that is absent counts zero. The walk visits every file in the bundle within the cap, and `modifiedAt` is the newest file time it saw — never the bundle directory's own mtime: a directory's mtime does not move when a file inside a subfolder changes, and "last modified" would then be a stale claim.

The walk is bounded by the existing per-installation file cap ([`discovery.md`](discovery.md)). On the cap, `bundle` is omitted and the resource carries `too-large`; contents read unknown rather than partly known, the same honesty an unreadable manifest already gets. A nested file the walk cannot parse — malformed hooks or MCP — reports the problem and omits `bundle` too; the manifest is still what makes the bundle readable, but a plugin whose own content cannot be read is Broken, not empty. OpenCode's JS/TS modules are `summary` detail and never carry a `bundle`, because there is no bundle to walk.

The preview is a projection, not the file. `ParsedResource.manifest` keeps the three fields the list and detail show, and the `plugin.json` tab renders those three as JSON. Carrying the manifest text would put a manifest into every state push, and [`diagnostics.md`](diagnostics.md) already refuses to log one at all. A preview that shows every key is a different feature with a different payload.

## Considered options

- **Add a `plugin:detail` channel.** Breaks the one-push contract and gives the renderer a second way to learn the same inventory; a filter and a focus link would each have to agree with it.
- **Read the bundle in the renderer.** The renderer has no filesystem privilege, which is the point of the scheme and the CSP ([`renderer-host.md`](renderer-host.md)).
- **Store the manifest's raw text.** A second representation of the same file, sent on every scan, and a value diagnostics would have to carve out an exception for. The screen needs three fields.
- **Trust the manifest to describe its own contents.** The formats disagree about whether contents are declared at all, and a declared list can disagree with the folder. The counts are what is on disk.
- **Count only when a bundle's detail opens.** There is no event for main to answer without a per-screen channel; the renderer would show zeros or a second loading state for a fact the scan already walked past.

## Consequences

- `adapters.md` states the `bundle` shape and the counting rules; `discovery.md` states the cap and the tests it implies. The result stays one value.
- The plugin codec gains one bounded walk per readable bundle. It visits every file in the bundle once, within the cap, so a pathological bundle degrades to Broken rather than hanging the scan.
- The scan's `filesRead` counter grows by the bundle files the walk touches. R8 in [`plan.md`](../product/plan.md) holds the cost, and “plugins are the first thing cut” still applies if it blows the budget.
- A plugin without a manifest, and an OpenCode module, keep `manifest` and `bundle` absent; the detail keeps its unknown and summary-only sentences instead of inventing zeros.
- The `plugin.json` tab keeps the manifest's three fields only. A later ticket that wants the whole file pays for a new fact, a new field and a new diagnostics decision; it does not quietly widen this one.
