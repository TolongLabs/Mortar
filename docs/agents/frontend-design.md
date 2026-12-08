# Design

How agents design web, desktop and mobile UI, and generate images. Two parts: a **gate** that opens every new design, and **lanes** that give each design skill one job.

Contents:

1.  [Precedence](#precedence)
1.  [The Figma gate](#the-figma-gate)
1.  [Lanes](#lanes)
1.  [Restraint](#restraint)
1.  [Before calling UI work done](#before-calling-ui-work-done)
1.  [Image generation](#image-generation)
1.  [Harness notes](#harness-notes)

## Precedence

A project's `DESIGN.md` is its visual spec (`AGENTS.md` / `CLAUDE.md` carry code conventions; `DESIGN.md` carries how it looks). If the project root has one, follow it: it wins over every skill below. It is written from the approved Figma file; when the two disagree, ask the user which one is current. In Mortar it is `docs/DESIGN.md`, and the Figma file's URL is at its top.

## The Figma gate

The gate runs when the project has no `DESIGN.md` and the work creates a new product, app, site or brand. It skips throwaway pages: visual explainers, artifacts, slides, and prototypes the user calls throwaway.

1. **Brief.** Run `/impeccable init` to write `PRODUCT.md` (audience, register, platforms). Done when the user confirms it.
2. **Direction.** Pick one direction and name one alternative, using the _Find_, _System_ and _Art direction_ lanes below. Done when every gate item has a concrete choice: hex/OKLCH values, font names, icon family.
3. **Build in Figma** through the Figma MCP ([Harness notes](#harness-notes) sets it up). Load `figma-use` before every `use_figma` call. Create the file with `figma-create-new-file`, build the system with `figma-generate-library`, and the screens with `figma-generate-design`. Done when the file holds every gate item as a named page.
4. **Stop.** Send the Figma URL and the gate items. Wait for the user to say "approved". Apply change requests in Figma and send the URL again. `DESIGN.md` and app code start only after approval.
5. **Write `DESIGN.md`** from the approved file: tokens from its variables, in the format `/impeccable document` uses, with the Figma URL at the top. Then build, using the lanes.

Gate items, one Figma page each:

- **Foundations**: color palette (light and dark), type scale, spacing, radius, elevation.
- **Brand**: logo, wordmark, voice in three adjectives.
- **Iconography**: one family, with the project's core icons.
- **Components**: buttons, inputs, navigation, cards, dialogs; each with variants and states.
- **Mockups**: the key screens for every target platform, with empty, loading and error states.

## Lanes

Each need has one owner. When two skills fit, the owner wins. Every owner but TolongDesign ships in `.agents/skills/`, the canonical skills directory (`docs/agents/skills.md`).

| Need                                                                  | Owner                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Find** a tool, library, font, icon set, gallery or MCP              | [TolongDesign](https://github.com/TolongLabs/TolongDesign), a catalogue, not a skill. Clone it once (`gh repo clone TolongLabs/TolongDesign`, then `bun install --frozen-lockfile`), then run `bun run find -- <text>` in its checkout; stack defaults in its `docs/PLAYBOOK.md` |
| **System**: style, palette, font pairing, UX rules for a product type | `ui-ux-pro-max`, `scripts/search.py "<query>" --design-system`. Skip `--persist`: `DESIGN.md` is the only written system                                                                                                                                                         |
| **Art direction** for public pages: landing, marketing, portfolio     | `design-taste-frontend` (taste-skill); `redesign-existing-projects` to upgrade an existing page                                                                                                                                                                                  |
| **Identity** boards and reference images                              | `brandkit`, `imagegen-frontend-web`, `imagegen-frontend-mobile`                                                                                                                                                                                                                  |
| **Build, critique, audit, polish** product UI                         | `impeccable`: ask it to build, then `critique`, `audit`, `polish`, `harden`, `adapt`                                                                                                                                                                                             |
| **Motion** and interaction feel                                       | `animate`, `review-animations`, `improve-animations`, `emil-design-eng` (emilkowalski/skills)                                                                                                                                                                                    |
| **Stress-test** a screen with worst-case data                         | `break-ui` (emilkowalski/skills)                                                                                                                                                                                                                                                 |
| **Pick a frontend library** (toast, OTP, charts, drag and drop)       | `pick-ui-library` (emilkowalski/skills), then open its TolongDesign doc for licence and price                                                                                                                                                                                    |

Starting points for direction, optional: the brand systems in [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md), one per folder under `design-md/<brand>/`. Load one at a time; they contradict each other by design.

## Restraint

Avoid unnecessary secondary labels and descriptions anywhere in the UI. Let the layout do the explaining. For example, a stat tile is a number and a short label, with no sentence under it.

## Before calling UI work done

Run `/impeccable audit` and `break-ui` on every changed screen, and `review-animations` when motion changed. When a Figma file exists, compare each built screen with its mockup screenshot.

## Image generation

- **Codex**: built-in `image_gen` tool, on by default, no `OPENAI_API_KEY` needed. Say "use your image generation tool" explicitly; for simple shapes the model otherwise scripts the image. Output lands in `~/.codex/generated_images/<session>/`.
- **Claude Code and Gemini CLI**: no image tool. Delegate to Codex: `codex exec --skip-git-repo-check "<prompt>. Use your image generation tool. Save to <path>"`

## Harness notes

- **Claude Code**: install the Figma plugin with `/plugin install figma@claude-plugins-official` for the Figma MCP; the Figma skills are in this repo. Sign in through `/mcp`: pick `figma`, then Authenticate. If the browser ends on a `localhost` connection error (common under WSL with a Windows browser), the sign-in did not complete; run it again from `/mcp`. The gate runs here by default.
- **Codex**: add Figma's MCP server with `codex mcp add figma --url https://mcp.figma.com/mcp`, then `codex mcp login figma`. Codex reads the Figma skills from `.agents/skills/`.
- **Gemini CLI**: this repo sets up no Figma MCP for it. Hand the gate to Claude Code or Codex.
- **Impeccable** detector hook: it is per machine, so a clone starts without it. Turn it on with `/impeccable hooks on`, or re-run the installer in `docs/agents/skills.md`, then restart.
