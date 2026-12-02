# Contributing

Harnspace is MIT licensed. Contributions are accepted under the same licence:
**inbound equals outbound**. There is no contributor licence agreement to sign
and no copyright assignment. By opening a pull request you agree that your
contribution is licensed under the terms in [`LICENSE`](LICENSE).

## The bar

`pnpm check` is the whole bar. It runs formatting, lint, typecheck, the unit
and integration tests, and the packaged end-to-end suite. CI runs the same
command, so a green local run is the same claim as a green pull request.

```sh
pnpm install
pnpm check
```

The packaged suite builds the app before launching it. `pnpm test:e2e:only`
reuses the last build when you are iterating on a test.
