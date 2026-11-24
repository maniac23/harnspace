# UI components

Every component under `src/renderer/src/components/ui/` comes from the shadcn-vue registry and is then patched to this repo's rules. The registry is a source of behaviour — primitives, accessibility, composition — not of values: its colours and its type and space steps belong to another project's palette.

Two of the patches are not preferences. `interface Props extends PrimitiveProps` does not compile: the SFC compiler cannot resolve an imported base interface, and the build fails with `Failed to resolve extends base type`. A barrel is banned by [`rules/vue.md`](../../../.config/opencode/rules/vue.md) as this repo applies it. A component added without those two patches either breaks the build or lands in review as a known violation.

## Adding one

```sh
pnpm dlx shadcn-vue@2.9.0 add <name> --yes --overwrite
```

Then, in this order:

1. **Rename the folder to PascalCase.** The registry writes `ui/dialog/`; this repo uses `ui/Dialog/`. macOS is case-insensitive, so a plain `mv` is not enough — rename through a temporary name, and check `git ls-files` afterwards. A case-only rename that git misses checks out as two directories on Linux, one shadowing the other.
2. **Delete the barrel.** Move the `*Variants` constant out of `index.ts` into `<Component>/variants.ts`, delete `index.ts`, and import from `./variants`. Components import the `.vue` file by path.
3. **Template first.** Move `<template>` above `<script setup>`. `vue/block-order` enforces it.
4. **Flatten the props.** Replace `interface Props extends PrimitiveProps` with a local interface carrying `as?: string | Component`, `asChild?: boolean`, plus the component's own props.
5. **Map the values to tokens.** Colours: `bg-primary` → `bg-accent`, `text-primary-foreground` → `text-on-accent`, `border-input` → `border-border-control`, `bg-background` → `bg-surface`, `ring-ring` → the focus ring from `base.css`. Type: `text-sm` → `text-base-medium`. Controls: `h-9` → `h-(--ah-size-control-md)`, `px-4` → `px-(--ah-space-5)`. Elevation: `shadow-xs`/`shadow-sm` → `shadow-flat` or nothing. Nothing may introduce a colour, a step or a radius that [`tokens.json`](../../src/tokens/tokens.json) does not have.
6. **Strip `dark:` utilities.** The tokens already carry both themes and `data-theme` selects them; a second mechanism is a second palette.
7. **Strip `outline-none` and the `focus-visible:ring-*` classes.** `base.css` draws the focus ring, on `accent-strong`, which is the pair the visual language measures. A component that removes the outline for its own ring also removes it for keyboard users the moment the ring is dropped.
8. **Check `cn`.** New registries import `cn` from the `cn` package; older ones emit `@/lib/utils`, which is why that file exists as a one-line alias. `lib/utils.ts` is the seam, not a place for logic.

Then `pnpm check`, and `pnpm screens` when the change is visible: it writes one PNG per route to `test-results/screens/` from the packaged app.

## Why not run `init`

`shadcn-vue init` rewrites the CSS entry with its own `:root` variable block. That is exactly the second source of truth [`visual-language.md`](visual-language.md) bans, and it would replace the mapping in `styles/app.css` that points the shadcn vocabulary at the tokens.

## Configuration the CLI needs

`components.json` holds the aliases. The CLI resolves them from the **root** `tsconfig.json`, so that file repeats the `@/*` path that `tsconfig.web.json` already declares; without it the CLI fails with `resolvedPaths: Required`.
