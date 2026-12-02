# The app is Harnspace and the identifier sweep is total

Status: accepted

The product shipped its prototype as Agent Hub. That name collides with the existing `Andy-usa/AgentHub` project, reads as a generic category label rather than a product, and is hard to find in a search. The app has no released build and no signing identity yet, so changing the name now is a text and identifier sweep; changing it after a signed build exists means migrating bundles, preferences, logs and every external reference. This is the last cheap moment.

The decision is a total rename, with no compatibility layer and no internal codename left behind:

- **The product is Harnspace.** The marketing name, window copy, prompts, documentation and test expectations all use it.
- **The package and bundle identify as Harnspace.** `package.json` uses `harnspace` and `Harnspace`; `electron-builder.yml` uses `dev.harnspace.app`; the packaged app is `Harnspace.app` with executable `Contents/MacOS/Harnspace`.
- **The renderer origin is part of the identity.** The custom protocol host, its origin, the CSP and the launch harnesses use `harnspace` / `app://harnspace`.
- **The environment and developer surfaces are renamed.** `HARNSPACE_HOME`, `HARNSPACE_DATA_DIR` and `HARNSPACE_ABORT_AT` replace the old `AGENT_HUB_*` names; the development profile is `Harnspace-dev`; the worktree prefix is `harnspace-`; the preload bridge is exposed as `window.harnspace`; the write staging prefix is `.harnspace-`.
- **Old names are not accepted as aliases.** No code reads the old environment variables, the old profile, the old origin or the old bridge global. A stale launch fails visibly instead of silently using two identities.

The developer's old `~/Library/Application Support/Agent Hub-dev` profile and the orphaned packaged-app profile at `~/Library/Application Support/Agent Hub` are deleted, not migrated. They contain only local state, and carrying them forward would keep the old identity on disk. The repository rename and the public flip are later steps in the 1.0 sequence; this decision fixes the identity that those steps publish. The frozen product audit keeps its historical wording, including the old name and the competitor reference, because it records what was true when it was written; the ADRs supersede its naming conclusions.

## Considered options

- **Keep Agent Hub and accept the collision.** The other project owns the search result and the package-name neighborhood, so the app would compete for its own name.
- **Rename only the visible product name.** Leaves the bundle id, origin, environment variables and developer profile on the old identity, which is the expensive part to change after signing.
- **Keep aliases for the old identifiers.** A compatibility layer preserves the split identity the rename exists to remove, and there are no released users whose state needs preserving.
- **Migrate the development profile.** Copies old caches, preferences and paths into the new identity for no product benefit; deleting it is cheaper and leaves a clean first launch.

## Consequences

- [`data.md`](../architecture/data.md), [`renderer-host.md`](../architecture/renderer-host.md) and [`diagnostics.md`](../architecture/diagnostics.md) describe the new paths, origin and environment names.
- [`issue-tracker.md`](../agents/issue-tracker.md), the root `AGENTS.md` and the worktree helper name the repository and worktree prefix as `harnspace`.
- ADR 0007 is retitled and its fixture home variable is renamed by this decision; its guidance otherwise stands.
- The packaged e2e suite launches `Harnspace.app`, asserts `app://harnspace`, and supplies `HARNSPACE_DATA_DIR` and `HARNSPACE_HOME`.
- The old identifiers remain only in this decision record, in git history, and in the frozen product audit where they are historical evidence.
