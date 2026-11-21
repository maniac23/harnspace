# The scan carries what the detail has to print

Status: accepted

The Skills detail pane shows a skill's frontmatter, its files with sizes, when a copy was installed and where from, and whether two copies are byte-identical. [`discovery.md`](../architecture/discovery.md) previously left three of those to other layers: frontmatter belonged on `ParsedResource` but had no field, the managed record's `installedAt` and origin were "the rest of the record" behind `data.md`, and the content-equality hash was "computed on demand ... in the detail view".

The renderer cannot read the filesystem. [`ipc.md`](../architecture/ipc.md) refuses a per-screen query channel and pushes the whole state once per scan, so "on demand in the detail view" has no implementation: main has no event to answer without breaking the one-push model. The scan result is therefore the only place those facts can live.

`ParsedResource.files` becomes a list of `{ path, size }` rather than display paths, because sizes come from the walk that already stats every file. `ParsedResource.frontmatter` carries top-level keys and their display values, verbatim including unknown keys, and no body. An `Installation` gains `managed?: { installedAt, origin }`, filled only when the baseline matches and the status is Managed or Drifted — exactly the rows [`skills-ux.md`](../product/skills-ux.md) prints the caption for.

The content hash is the one addition with a performance story, so it is bounded: the scan hashes a skill resource only when more than one physical copy of that normalised name exists. That is the handful the detail compares, not the whole tree, and it reuses the hash already computed for a managed baseline at the same path.

## Considered options

- **Add a `skill:detail` channel.** Breaks the one-push contract and gives the renderer a second way to learn the same inventory; a filter, a rescan and an attention deep link would each need to agree with it.
- **Compute identical copies from file counts or descriptions.** Cheap, and wrong: the glossary's "same content" means equal tree hashes, and an equal-looking summary is the one claim the detail must not make without evidence.
- **Hash every resource during every scan.** Simple, and spends the scan's budget on the common case where a name has one copy and nothing compares it.
- **Put the managed record in `AppState` beside the scan.** Two representations of one Installation, and the renderer would have to join them by path — the join the scan already performs to decide the status.

## Consequences

- `discovery.md` and `adapters.md` state the extended shapes; the result remains one value, and the renderer still derives every screen from it.
- A baseline built only for matching (the minimum triple) still works; the caption is absent rather than invented, which is the same honest absence a Detected row already shows.
- A second copy only pays for one tree hash, and only where the detail has something to compare.
