# Contributing to Mortar

A merge to `main` deploys the live demo on Render once the `CI` workflow's checks pass, and there is no staging. Read this once before your first pull request; the issue and pull request forms walk you through the rest. Agents read it too, through [`AGENTS.md`](/AGENTS.md).

Contents:

1.  [The journey of a change](#the-journey-of-a-change)
1.  [One lane to main](#one-lane-to-main)
1.  [Issues](#issues)
1.  [Branches](#branches)
1.  [Commits](#commits)
1.  [Pull requests](#pull-requests)
1.  [Merging](#merging)
1.  [Dependabot pull requests](#dependabot-pull-requests)
1.  [Parallel work](#parallel-work)
1.  [When something breaks on the live site](#when-something-breaks-on-the-live-site)
1.  [Never do these](#never-do-these)

## The journey of a change

```text
Issue ──► Branch ──► Commits ──► Pull Request ──► Review ──► Squash Merge ──► Live
 what      your       small       template         check is   once the human   check it
 and why   copy       steps       filled in        green      says so          works
```

**CLI first.** Use `gh` for anything GitHub. When a dashboard step is unavoidable, record the exact steps in the pull request body so it is reproducible.

## One lane to main

Every change reaches `main` through a pull request. The ruleset "main: pull requests only" refuses a direct push, a force push and a deletion, and it requires the `CI` check, for everyone.

- **Code, config and workflows:** issue, branch, pull request, squash merge. A one-line fix still takes a branch.
- **Docs only:** prose under `docs/**` and root prose such as `README.md` also takes a branch and a pull request, but it needs no issue and no header, and it does not redeploy: Render ignores `docs/**` and `**/*.md`.
- **The WhatsApp agent's wording:** a change to only `mortar.md`, `mortar-external.md` and `mortar-internal.md` in `agent/prompts/`, and the `.yml` files of `agent/characters/mortar/`, needs no issue, no header and no `code-review` run. The `Agent` check must pass.
- **Markdown is not automatically docs.** `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `REVIEW.md`, `docs/agents/**`, `.claude/**`, `.agents/skills/**` and `.github/*.md` change how agents behave. They take an issue and the header whatever their size.

## Issues

- **Start with an issue,** then write the plan in it, then branch.
- **Use a form:** **Task** or **Bug**. Blank issues are turned off. An issue filed from the CLI reproduces the form's sections, and is incomplete without **Acceptance Criteria** and **File Scope**.
- **Labels:** `type:task` or `type:bug`, one `area:*`, and a `priority:*` (`priority:high` or `priority:low`) where it matters.
- **Assignee:** the person who will do it. An issue opened without one goes to its author, or to `AlaskanTuna` when GitHub cannot assign the author.
- **Milestone:** every issue has one. Work that does not gate `Finalist Presentation` (due 15 Dec 2026) goes in `After Presentation`. An issue opened without one is labelled `needs-milestone` until a person picks (#195).
- **One deliverable per issue.** If it needs more than one pull request, split it.
- **Suggestions go in #75:** anyone who posts, triages or fixes a suggestion from #75 follows [Suggestions issue](/docs/agents/suggestions.md), including posting a Fix Update comment in #75 when its pull request opens.
- **Check for duplicates and conflicts** with `gh` first. See [GitHub issues and pull requests](/docs/agents/github.md).

## Branches

Name every branch `<type>/<short-topic>`, in lowercase with hyphens, using the commit types below: `feat/chase-quick-confirm`, `fix/persona-switch-home`, `chore/update-eslint`.

- **Start from fresh `main`:** `git switch main` and `git pull` first.
- **One branch, one change.** Do not reuse a merged branch for new work.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <description>`, a single imperative sentence in lowercase with no trailing period.

```text
feat(today): add a confirm button to each chase card
fix(import): keep the unit number when a row has no layout
docs(architecture): explain the snapshot cache lifetime
```

- **Types:** `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `style`, `perf`.
- **Scopes:** `ui`, `bookings`, `case`, `today`, `manager`, `legal`, `forecast`, `sales-chart`, `messages`, `documents`, `import`, `settings`, `nav`, `demo`, `docs`, `agents`, `graph`, `deploy`, `core`, `server`, `harness`.
- **Small steps:** commit each working step separately.
- **The pre-commit hook** formats and lints staged files. If it fails, read the message, fix it and commit again.
- **An agent proposes the message; the human authorizes the commit.** commitlint checks the format in the `commit-msg` hook.

## Pull requests

- **One thing per pull request.** If the title needs the word "and", split it.
- **Fill in the template** and link the issue with `Closes #12` under What Changed. Keep the body tight: the diff carries the detail, the body carries the intent.
- **Lead with the header.** `## Summary` holds one plain sentence, the review fields as a `| Field | Answer |` table with one row each, and one visual: a diagram image, a Before and After table of images, a results table, or `Visual: none, <reason>` for a small fix. `Risk` is the tier the changed paths set, which `bun scripts/pr-header.ts tier` prints: Low for docs, copy and tests, High for a path `HIGH` in that script lists, and Medium for anything else. `Review` is Read on High, a Medium or High change fills in `How to revert`, and `Review findings` counts the one review pass, such as `11: 8 fixed, 0 wrong, 2 intended, 1 did not matter`. A pull request whose title's type is `fix` adds an `Introduced by` row: the pull request that caused the bug, `older than tracking`, `outside cause` or `not a bug`. `## What Changed` comes next. It wins over the `pr` skill's shape. `scripts/pr-header.ts` checks it in `CI` and `.github/workflows/pr-header.yml`. Releases, Dependabot and docs-only pull requests need no header, and `docs/agents/` and the agent files are not docs here.
- **Attach images, do not commit them.** `gh pr create --body-file body.md --attach ./screenshot.png` (gh 2.99 or later) uploads the file and rewrites the path. Synthetic data only, and give each image alt text. `docs/assets/verification/` keeps what it already holds and takes nothing new.
- **Run the checks locally:** `bun run format`, then `bun run verify`, then `bun run build`, before pushing. `CI` runs `bun run verify` and `bun run build` on every pull request and on `main`.
- **Check open pull requests** for overlapping files and name any overlap. See [GitHub issues and pull requests](/docs/agents/github.md).
- **One review, by the person who merges, tuned by [`REVIEW.md`](/REVIEW.md).** The author opens the pull request after `bun run verify` and `bun run build`. The review itself happens at the merge, on the commit that lands: see [Merging](#merging). `REVIEW.md` says what Important means here, caps the Nits and lists what not to report; every agent session loads it.
- **Buyer Data Checklist:** mandatory when the diff touches `server/`, `packages/core/src/profiles.ts`, fixtures or an export.
- **Docs move with the code.** A change in behaviour updates the file in `docs/architecture/` that describes it. A change that picks between options adds or rewrites its record in `docs/decisions/` ([how](/docs/decisions/README.md)). Both go in the same pull request.
- **Docs follow the [Markdown style guide](/docs/agents/markdown-style.md).** Every doc opens with a contents list, links across folders with explicit `/docs/...` paths, and keeps each paragraph on one line.
- **The graph is never committed.** `graphify-out/` is gitignored; build it locally with `bun run graph`. See [Graphify](/docs/agents/graphify.md).
- **Prove it on the real surface.** "It compiles" and "the tests pass" are not "it works". Say exactly what was and was not exercised.
- **Read the whole diff,** including anything an agent wrote. If you cannot explain a change, do not ship it.

## Merging

- **Squash and merge, then delete the branch,** once the human says so: `gh pr merge --squash --delete-branch`. Edit the squash title into the commit format above.
- **Green checks only.** Render deploys `main` only after `CI` passes.
- **Review it first, once.** The person who merges runs the `code-review` skill on the pull request's diff against `origin/main`, then posts the whole result as one comment (`gh pr comment <number> --body-file <file>`) whose first line is `Merge review of <full head commit sha>: pass` or `block`. Block means an Important finding stands: the author fixes it, and the new commit gets its own review. This is held by review, not by a hook, and a release pull request from the release bot is exempt.
- **A stacked pull request is the one case where `--delete-branch` is wrong.** Deleting a branch closes every pull request based on it. Merge the child first, or merge the parent without `--delete-branch` and sweep the branch once the child lands.
- **Check the live demo:** once `CI` passes on `main` and Render finishes deploying, check `/api/health` for the new commit and try your change on the live site.

## Dependabot pull requests

Dependabot opens one grouped pull request a month for each ecosystem, `bun` and `github-actions`. It opens a separate pull request for a major version of one package, and for a security fix. It never rebases them by itself (`rebase-strategy: disabled` in `.github/dependabot.yml`), so a new one is usually behind `main`. Take each one through these steps:

1. **Ask for a rebase:** `gh pr comment <N> --body "@dependabot rebase"`. The push can take 5 minutes or more. If Dependabot closes the pull request and opens a new one instead, continue with the new one.
2. **Wait for green checks:** `gh pr checks <N> --watch`. When a check fails, read its log before you blame the update.
3. **Read what it updates:**
   - **"Bump the bun group":** minor and patch updates only. Merge it on green.
   - **One package:** a major version or a security fix. Read its release notes for breaking changes before merge.
   - **"Bump the github-actions group":** this group can hold major versions. Read the changes of each action that moves a major version.
4. **Merge it** once the human says so: `gh pr merge <N> --squash --delete-branch`.

## Parallel work

- **One isolated worktree per branch.** Prefer the harness's native worktree support over `git worktree add` by hand.
- A new worktree gets its `.env` copied once, at creation, and never refreshed. `.claude/hooks/env-drift.mjs` names drifted keys at session start.
- **Review agents stay in the main checkout.** A reviewer in a fresh worktree reviews a clean tree instead of your diff, which reads as a pass.

## When something breaks on the live site

1.  **Tell the team first:** post in the team chat with a screenshot and the page link.
1.  **Revert, don't patch:** open the merged pull request on GitHub, click **Revert** and merge the revert pull request. This restores the last working version within minutes.
1.  **Fix calmly:** open a bug issue, then fix it on a new branch through the normal journey.

## Never do these

- **Push straight to `main`:** the ruleset refuses it. Always go through a pull request.
- **Commit secrets:** `.env`, API keys, session tokens. `.env.example` holds placeholders only.
- **Commit real buyer data:** Mortar holds synthetic data only. Never put real buyer names, IC numbers, phone numbers or financial statements in code, fixtures, screenshots or issues.
- **Force-push or rewrite published history.**
- **Bypass the checks:** do not disable a test, lint rule or hook to make a failure go away. Ask instead.
