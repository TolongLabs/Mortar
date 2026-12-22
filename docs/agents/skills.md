# Agent skills

Skills are reusable instruction packs that a coding agent loads when a task matches their description. They are committed, so every collaborator's agent has them on clone. They come from three collections installed from [skills.sh](https://www.skills.sh) with the `skills` CLI and recorded in `skills-lock.json`, plus [Impeccable](#pbakausimpeccable), which ships its own installer.

Contents:

1.  [Where skills live](#where-skills-live)
1.  [Install and update](#install-and-update)
    1.  [On Windows](#on-windows)
1.  [House style and upstream text](#house-style-and-upstream-text)
1.  [obra/superpowers](#obrasuperpowers)
1.  [mattpocock/skills](#mattpocockskills)
1.  [leonxlnx/taste-skill](#leonxlnxtaste-skill)
1.  [emilkowalski/skills](#emilkowalskiskills)
1.  [nextlevelbuilder/ui-ux-pro-max-skill](#nextlevelbuilderui-ux-pro-max-skill)
1.  [figma/mcp-server-guide](#figmamcp-server-guide)
1.  [Hand-vendored skills](#hand-vendored-skills)
1.  [pbakaus/impeccable](#pbakausimpeccable)
1.  [Which skill first](#which-skill-first)

## Where skills live

`.agents/skills/<name>/` is the canonical copy, read directly by Codex and other agents. `.claude/skills/<name>` is a symlink to it, which is what Claude Code reads. One copy, every harness.

**Impeccable is the one exception.** It lives at `.claude/skills/impeccable/` and is not in `skills-lock.json`; never replace it with a broken symlink or remove its local agents.

## Install and update

```shell
bunx skills add obra/superpowers
bunx skills add mattpocock/skills
bunx skills add leonxlnx/taste-skill
```

Each command installs or refreshes that collection and updates `skills-lock.json`. Commit the lock file and the skill directories together so every clone loads the same instructions. `bunx skills experimental_install` restores every skill from the lock file.

### On Windows

Each `.claude/skills/<name>` entry is a symlink into `.agents/skills/`. With git's default `core.symlinks=false` on Windows, they check out as text files and Claude Code loads no project skills. Turn on Developer Mode, sign out and back in, then run:

```powershell
git config core.symlinks true
Get-ChildItem .claude/skills -File | Remove-Item
git checkout -- .claude/skills
```

For a fresh clone, pass `-c core.symlinks=true` to `git clone` instead.

## House style and upstream text

The no-em-dash, no-emoji rule covers what Mortar writes, and `bun run check` enforces it (`scripts/house-style.ts`). Skills installed from `skills-lock.json`, and `impeccable`, are upstream text and stay byte-for-byte upstream so updates stay clean; they are exempt from the em dash rule:

- `obra/superpowers` (15): `brainstorming`, `diagnosing-superpowers`, `dispatching-parallel-agents`, `executing-plans`, `finishing-a-development-branch`, `receiving-code-review`, `requesting-code-review`, `subagent-driven-development`, `systematic-debugging`, `test-driven-development`, `using-git-worktrees`, `using-superpowers`, `verification-before-completion`, `writing-plans`, `writing-skills`.
- `mattpocock/skills` (38): `ask-matt`, `claude-handoff`, `code-review`, `codebase-design`, `diagnosing-bugs`, `domain-modeling`, `git-guardrails-claude-code`, `grill-me`, `grill-with-docs`, `grilling`, `handoff`, `implement`, `implement-spec`, `improve-codebase-architecture`, `loop-me`, `migrate-to-shoehorn`, `pr`, `prototype`, `research`, `resolving-merge-conflicts`, `retro`, `scaffold-exercises`, `setup-matt-pocock-skills`, `setup-pre-commit`, `setup-ts-deep-modules`, `tdd`, `teach`, `to-questionnaire`, `to-spec`, `to-tickets`, `triage`, `wait-what`, `wayfinder`, `wizard`, `writing-beats`, `writing-for-agents`, `writing-fragments`, `writing-shape`.
- `leonxlnx/taste-skill` (13): `brandkit`, `design-taste-frontend`, `design-taste-frontend-v1`, `full-output-enforcement`, `gpt-taste`, `high-end-visual-design`, `image-to-code`, `imagegen-frontend-mobile`, `imagegen-frontend-web`, `industrial-brutalist-ui`, `minimalist-ui`, `redesign-existing-projects`, `stitch-design-taste`.
- `emilkowalski/skills` (10), `figma/mcp-server-guide` (15) and `nextlevelbuilder/ui-ux-pro-max-skill` (1): every skill the three sections below name.
- `pbakaus/impeccable`: `impeccable` and its `.claude/agents/impeccable-*.md` subagents.

The WhatsApp agent under `agent/` is exempt too: its code came from another repository and its tests hold emoji on purpose. New text in `agent/README.md` and `agent/prompts/` follows the rule.

## obra/superpowers

Process skills by Jesse Vincent (`obra`), at https://www.skills.sh/obra/superpowers. They define how work flows rather than what to build: `using-superpowers` loads at the start of a session and routes to the others.

- `brainstorming`: turn an idea into a design and a written spec before any code.
- `writing-plans`, `executing-plans`, `subagent-driven-development`: write and run step-by-step implementation plans.
- `test-driven-development`, `systematic-debugging`, `verification-before-completion`: red-green-refactor, evidence before claims.
- `requesting-code-review`, `receiving-code-review`, `finishing-a-development-branch`, `using-git-worktrees`, `dispatching-parallel-agents`, `writing-skills`.

Reach for this collection whenever a task is bigger than a one-file fix. `AGENTS.md` wins where a skill disagrees with it, for example on when to commit or merge.

## mattpocock/skills

Engineering and writing skills by Matt Pocock, at https://www.skills.sh/mattpocock/skills. Thirty-seven of them are installed from `skills-lock.json`. The ones used most in this repository:

- `grilling` and `grill-me`: stress-test a plan or decision with questions.
- `codebase-design`, `improve-codebase-architecture`, `domain-modeling`: deep modules, seams, and shared vocabulary.
- `tdd`, `diagnosing-bugs`, `code-review`, `implement`, `implement-spec`.
- `research`: investigate a question against primary sources and save the findings as Markdown.
- `writing-for-agents`: how to write `AGENTS.md`, skills, and any document an agent consumes.
- `handoff`, `wizard`, `setup-pre-commit`, `to-spec`, `to-tickets`, `retro`.

Reach for this collection for design thinking, research, and documents. `git-guardrails-claude-code` and `setup-pre-commit` set up tooling Mortar intentionally handles differently (git hooks in `.husky/` without Claude approval prompts); leave them unused here.

## leonxlnx/taste-skill

Frontend design skills at https://www.skills.sh/leonxlnx/taste-skill. Thirteen are installed. They exist to keep generated UI from looking generic.

- `design-taste-frontend`: landing pages, portfolios, and redesigns, with a strict pre-flight checklist.
- `redesign-existing-projects`, `high-end-visual-design`, `minimalist-ui`, `industrial-brutalist-ui`: specific visual directions.
- `brandkit`, `image-to-code`, `imagegen-frontend-web`, `imagegen-frontend-mobile`, `stitch-design-taste`: image-led design work.
- `gpt-taste`, `full-output-enforcement`.

Reach for these when a brief calls for a specific visual direction; `impeccable` is the default entry point for page work. For Mortar, `docs/DESIGN.md`, [Vercel's web interface guidelines](https://vercel.com/design/guidelines) and [Geist](https://vercel.com/geist) take precedence where `taste-skill` disagrees.

## emilkowalski/skills

Motion and interaction skills by Emil Kowalski, at https://github.com/emilkowalski/skills. Ten are installed. Its `prototype` would overwrite this repo's `prototype` from `mattpocock/skills`, and its phone and Swift skills do not apply to a web app. Name them explicitly, never `'*'`.

- `animate`, `improve-animations`, `review-animations`: add motion, improve it, and review it before calling it done.
- `animation-performance`, `find-animation-opportunities`, `animation-vocabulary`: keep motion in the frame budget, find what should move, and name an effect.
- `emil-design-eng`: the design engineering bar behind the others.
- `break-ui`: stress-test a screen with worst-case data.
- `pick-ui-library` and `ask-sonner`: choose a frontend library, and work with the Sonner toast library. `pick-ui-library` runs only when invoked.

## nextlevelbuilder/ui-ux-pro-max-skill

`ui-ux-pro-max`, at https://github.com/nextlevelbuilder/ui-ux-pro-max-skill: style, palette, font pairing and UX rules for a product type, searched locally with `scripts/search.py "<query>" --design-system` (Python 3). It ships about 3.5 MB of data files. Skip `--persist`: `docs/DESIGN.md` is the only written design system.

## figma/mcp-server-guide

Figma's own skills for its MCP server, at https://github.com/figma/mcp-server-guide, the same source as Figma's Claude Code plugin. Fifteen are installed, all but the SwiftUI one. The Figma gate uses `figma-use` (load it before every `use_figma` call), `figma-create-new-file`, `figma-generate-library` and `figma-generate-design`; `figma-design-to-code` is required before `get_design_context`, and `figma-implement-motion` turns a mockup's motion into code. The rest cover FigJam, Slides, diagrams, specs, Code Connect, shaders, generative plugins and motion in Figma. The MCP server itself is set up per machine (`docs/agents/frontend-design.md`, Harness notes).

## Hand-vendored skills

`principles`, `blast-radius`, `no-comments`, `create-verification-skill`, `maintain-verification-skill`, `observability-and-instrumentation`, `shipping-and-launch`, and `security-and-hardening` are not in `skills-lock.json`. They were adapted by hand, so the house style covers them. `.agents/skills/README.md` says when to reach for each, and `.agents/skills/.pstack-provenance` (the first five) and `.agents/skills/.addyosmani-provenance` (the last three) record where each came from and every local change. Mortar has no `verify` skill: `bun run verify` and running the app with `bun run dev` are the proof.

## pbakaus/impeccable

The design language for the AI harness itself, at [impeccable.style](https://impeccable.style). One skill, 24 sub-commands, and a deterministic detector for the patterns that make generated UI look generated. Run it as `/impeccable <command> [target]`; `/impeccable` alone prints the menu.

- `critique`, `audit`, `polish`: review a surface, then close the findings.
- `quieter`, `distill`, `layout`, `typeset`: tone down, strip back, fix rhythm.
- `bolder`, `colorize`, `animate`, `delight`: the other direction.
- `harden`, `onboard`, `clarify`, `adapt`, `optimize`: states, first runs, copy, devices, performance.
- `init` and `document`: capture product truth and record the visual system.

It reads `docs/PRODUCT.md` and `docs/DESIGN.md` as this repo's authorities, so those files stay canonical and no rival copies appear at the root.

Unlike the three collections above it is installed by its own CLI, because it ships more than Markdown: a Rust engine binary, four Claude Code subagents (`.claude/agents/impeccable-*.md`), and a design hook.

```shell
bunx impeccable@latest install --providers=claude,codex --scope=project --yes
bunx impeccable update
```

- The engine binary (about 15 MB per OS) is gitignored. Each machine's launcher fetches a checksum-verified copy into `~/.impeccable/bin/<version>/` on first run, so a fresh clone needs nothing but the update command above.
- The Claude Code hook lands in `.claude/settings.local.json`, which git ignores, so it stays per-machine. Re-run the installer, or `/impeccable hooks on`, to enable it on yours. Codex reads `.codex/hooks.json`, which is committed; approve it once via `/hooks`.
- `.impeccable/` holds its working files. Shared artifacts (`config.json`, `design.json`, `surfaces/*.md`, `critique/*.md`) are tracked; screenshots, caches and per-developer overrides are not.

## Which skill first

| Task                                  | Start with                                  |
| ------------------------------------- | ------------------------------------------- |
| New feature or behaviour change       | `brainstorming`, then `writing-plans`       |
| Bug, failing test, slow path          | `systematic-debugging` or `diagnosing-bugs` |
| Reviewing or landing a branch         | `requesting-code-review`                    |
| Page, layout, or visual change        | `impeccable`                                |
| Docs for agents (`AGENTS.md`, skills) | `writing-for-agents`                        |
| Questions with sources                | `research`                                  |
