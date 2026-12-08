# 0030. Claude Code runs no PreToolUse or PostToolUse hook, and git hooks with CI hold the rules

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Coding agent harnesses can wire `PreToolUse` and `PostToolUse` hooks to intercept file writes, shell commands or pull request opens before they run. In Mortar, interactive approval hooks interrupt the owner with repeated yes or no prompts during normal work, and those checks only cover one harness while bypassing other editors or terminal commits.

## Decision

`.claude/settings.json` defines only a `SessionStart` hook (`.claude/hooks/env-drift.mjs` reporting local `.env` key drift) and runs zero `PreToolUse`, `PostToolUse`, `Stop` or `UserPromptExpansion` hooks. Repository rules are enforced at commit time by Husky git hooks (`.husky/pre-commit` running Gitleaks when installed and `lint-staged`; `.husky/commit-msg` running `commitlint`) and on every branch and `main` push by `.github/workflows/ci.yml`.

## Consequences

- Coding sessions run uninterrupted without modal tool-use approval prompts.
- Every commit and pull request passes the exact same git hooks and CI checks regardless of which editor or agent wrote the change.
- Pull request header formatting is checked in CI rather than blocked locally before `gh pr create` runs.

## Alternatives

| Option                                         | Why not                                                                                              |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Claude Code `PreToolUse` / `PostToolUse` hooks | Approval hooks interrupt the owner with constant yes or no prompts and cover only one agent harness. |

## References

- #195: hook and CI alignment.
- [`.claude/settings.json`](/.claude/settings.json): `SessionStart`-only Claude Code hook wiring.
- [`docs/agents/hooks.md`](/docs/agents/hooks.md): hook inventory and rationale.
- [`.husky/pre-commit`](/.husky/pre-commit) and [`.husky/commit-msg`](/.husky/commit-msg): local git hooks.
- [`.github/workflows/ci.yml`](/.github/workflows/ci.yml): CI verification gate.
