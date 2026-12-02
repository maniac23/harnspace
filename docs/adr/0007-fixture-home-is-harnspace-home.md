# Name the fixture home `HARNSPACE_HOME`

Status: accepted

The home root a launch resolves against comes from `HARNSPACE_HOME` when it is set, and from the user's home otherwise. This is the variable the architecture documents mean by "fixture home, `HOME` overridden": `test/setup.ts` points `HOME` itself at a throwaway tree, so a module that bypasses the seam still cannot reach a real agent directory, and the app reads this variable because it needs a value it can also refuse. Under test, a missing `HARNSPACE_HOME` throws rather than falling back to the real home.

Five documents (`discovery.md`, `adapters.md`, `data.md`, `mcp.md`, `write-path.md`) describe their tests as running "against a fixture home, `HOME` overridden". None named a variable, so the name was open until #19 implemented it; leaving it open invites the next module to read `HOME` directly, which is the one thing the seam exists to prevent.

## Considered options

- **Read `HOME` itself.** The literal reading of the documents, and no new name to learn. Rejected: `HOME` is the value the real home also arrives through, so "test" and "shipped" become indistinguishable at the read site, and the suite cannot fail closed — any run has a `HOME`.
- **Derive the root from `app.getPath('home')`.** Symmetrical with the app's own data directories. Rejected: it needs a ready Electron app, so the pure scan could not be tested without one, and `app.getPath` is indistinguishable from the real home in exactly the same way.
- **A single test-only module that patches `os.homedir()`.** One monkey-patch instead of a seam. Rejected: it changes behaviour by side effect, misses modules that capture the path early, and would still let a shipped build reach the real home through the same call.

## Consequences

- `src/main/paths.ts` is the only module that may name `homedir`, `HOME` or `app.getPath('home')`; a lint rule and an import-graph test fail the build elsewhere, so this document's variable is never bypassed by a module reading the environment itself.
- The five "`HOME` overridden" test recipes need no rewrite: `test/setup.ts` does override `HOME`, and `HARNSPACE_HOME` is the value the app reads from that fixture. `plan.md`'s R3 and S3 rows name the variable so the two are not confused again.
- A packaged test that forgets the variable reads the real home. That is why `test/e2e` sets it explicitly, and why the failure mode is a comment on the launch options rather than a default.
