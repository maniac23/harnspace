# Visual language

Superseded. This document used to be the normative design document; the design system now has one owner per concern, and no rule lives here. It stays as a pointer so a link that landed here still lands somewhere truthful.

| What you are looking for                                                         | Owner                                                                                                                                                              |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Every value: colour, type, space, size, radius, elevation, motion, glass, chrome | [`src/tokens/tokens.json`](../../src/tokens/tokens.json) — the input; [`build.mjs`](../../src/tokens/build.mjs) generates `tokens.css` from it                     |
| Roles, principles, scales, themes, window chrome, glass policy, the ban list     | [`DESIGN.md`](DESIGN.md)                                                                                                                                           |
| Contrast criteria, floors and the measured pairs                                 | [`DESIGN.md`](DESIGN.md)'s Contrast; the pair list is [`src/tokens/contrast.ts`](../../src/tokens/contrast.ts)                                                     |
| Icons, their sizes and the agent marks                                           | [`icons.md`](icons.md)                                                                                                                                             |
| Components and the contracts they keep                                           | [`components.md`](components.md)                                                                                                                                   |
| The rail, the draggable page header and the absent toolbar                       | [ADR 0014](../adr/0014-shell-chrome-rail-header-drag.md); [`renderer-host.md`](../architecture/renderer-host.md) is normative for the rest of the shell            |
| Screen composition — which surface exists, what a split view contains            | [`skills-ux.md`](../product/skills-ux.md), [`dashboard-ux.md`](../product/dashboard-ux.md), [`mcp-ux.md`](../product/mcp-ux.md); the remaining screens are unowned |
| The rendered system, both themes, with contrast measured live                    | [`docs/design/guide/`](guide/)                                                                                                                                     |
| Copy and tone                                                                    | unowned                                                                                                                                                            |
| Accessibility audit beyond contrast                                              | post-MVP                                                                                                                                                           |

The architecture documents remain normative for their own ground: shell mechanics in [`renderer-host.md`](../architecture/renderer-host.md), discovery in [`discovery.md`](../architecture/discovery.md), writes in [`write-path.md`](../architecture/write-path.md). Do not add a rule to this file.
