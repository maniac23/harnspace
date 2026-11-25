# Agent marks

Official marks, vendored so the app stays offline. **No modification of any kind** — no recolouring, no path edits, no cropping. Colour variants are separate upstream files, not a CSS filter.

| File                   | Agent          | Upstream source                                                        | Terms                                                                                                                           |
| ---------------------- | -------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `claude-code.svg`      | Claude Code    | `https://claude.ai/favicon.svg`                                        | Anthropic trademark guidelines: use only in pre-approved material; no alterations                                               |
| `codex-on-light.svg`   | Codex          | `OpenAI-Logos-2025.zip` → `SVGs/OpenAI-black-monoblossom.svg`          | OpenAI brand terms: secondary to our own name, permission revocable; **no Codex glyph exists**, so the OpenAI Blossom stands in |
| `codex-on-dark.svg`    | Codex          | `OpenAI-Logos-2025.zip` → `SVGs/OpenAI-white-monoblossom.svg`          | as above                                                                                                                        |
| `opencode.svg`         | OpenCode       | `github.com/sst/opencode` → `packages/identity/mark.svg`               | MIT repository licence; no brand page published                                                                                 |
| `cursor-on-light.svg`  | Cursor         | `cursor-brand-assets.zip` → `General Logos/Cube/SVG/CUBE_2D_LIGHT.svg` | Cursor brand page: "represent Cursor consistently and accurately"; no usage terms published                                     |
| `cursor-on-dark.svg`   | Cursor         | `cursor-brand-assets.zip` → `General Logos/Cube/SVG/CUBE_2D_DARK.svg`  | as above                                                                                                                        |
| `copilot-on-light.svg` | GitHub Copilot | `brand.github.com/GitHub_Logos.zip` → `Copilot_Icon_Black.svg`         | GitHub logo guidelines: identification only, never as our product icon, no colour changes                                       |
| `copilot-on-dark.svg`  | GitHub Copilot | `brand.github.com/GitHub_Logos.zip` → `Copilot_Icon_White.svg`         | as above                                                                                                                        |

Retrieved 2026-11-24. All eight files are the upstream artefacts byte-for-byte.

Two things the file names encode, and both are load-bearing:

- **`-on-light` / `-on-dark` is not a preference.** GitHub, OpenAI and Cursor publish a separate file for each background, so the theme swap is a second upstream asset, never a filter or a `fill` override. Anthropic's spark is one brand-coloured file and OpenCode's mark is one dark chip, so neither has a variant — and neither gets one.
- **The marks are trademarks of their owners, not licensed assets of this project.** They identify products this app reads. They never appear in navigation, never as this app's own icon, and never carry a status or an accent colour. `docs/design/icons.md` records the full rule set.
