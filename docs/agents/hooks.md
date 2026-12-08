# Hooks

Hooks turn rules into enforcement. `.claude/settings.json` holds only the Claude Code wiring; this page says what each hook does.

Contents:

1.  [Where a hook lives](#where-a-hook-lives)
1.  [Claude Code hooks](#claude-code-hooks)
1.  [Git hooks](#git-hooks)

## Where a hook lives

- `.claude/hooks/` holds the hooks Claude Code runs.
- `scripts/` holds what `bun run` and git hooks run.
- Every command in `.claude/settings.json` keeps the `[ ! -f <file> ] ||` guard, so a checkout without the file skips the hook instead of failing.
- A hook reads only what it needs and prints no file content, command text or secret value.

## Claude Code hooks

Mortar has no `PreToolUse`, `PostToolUse`, `Stop` or `UserPromptExpansion` hooks. The owner wants no yes or no prompts, so the rules those hooks hold elsewhere are enforced in Mortar by the git hooks and CI.

| Event        | Hook                          | What it does                                                                                                                    |
| ------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| SessionStart | `.claude/hooks/env-drift.mjs` | Reports when the local, gitignored `.env` disagrees with `.env.example` or with the main checkout. It names keys, never values. |

## Git hooks

Husky (`.husky/`) runs two git hooks on every commit. `bun install` sets them up.

- **pre-commit** refuses a commit that stages `graphify-out/`, unless it is a merge commit whose copy equals the merged commit's (`scripts/graph-in-commit.sh`). It then scans staged changes with Gitleaks when Gitleaks is installed, and runs `lint-staged` (ESLint `--fix` and Prettier).
- **commit-msg** runs commitlint against Conventional Commits.

CI runs `bun run verify` on every pull request. Still run it before every push, and rely on the hooks for commits.
