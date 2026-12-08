# 0029. Every pull request opens with a header checked by `scripts/pr-header.ts`

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Human and agent pull requests arrive faster than maintainers can read every full diff from top to bottom. Free-form descriptions often bury risk, reversibility, what was not tested, and whether the reviewer needs to Read or Skim near the bottom of the body, or omit a visual proof altogether.

## Decision

Every non-exempt pull request opens with `## Summary` containing one plain sentence, the two-column `| Field | Answer |` table (`Risk`, `Review`, `Action needed`, `Not tested`, `Door`, `Blast radius`, `Start at`, plus `How to revert` on Medium or High and `Introduced by` on `fix` titles), and one visual (or `Visual: none, <reason>`), followed by `## What Changed` linking the issue. `scripts/pr-header.ts` validates this structure and computes `Risk` from changed paths (`bun scripts/pr-header.ts tier`) in `.github/workflows/ci.yml` and `.github/workflows/pr-header.yml` (on body or title edits).

## Consequences

- Reviewers see risk tier, required depth (`Read` vs `Skim`), revert instructions and visual evidence at the top of every pull request.
- High-risk paths (`server/db/`, session/entry, `profiles.ts`, workflows, `.husky/`, `Dockerfile`) cannot mark `Review` as `Skim`.
- Bot authors (`dependabot[bot]`, `github-actions[bot]`), `chore(main): release` pull requests and pure docs-only diffs (`docs/**` excluding `docs/agents/**` and root `README.md`) are exempt.
- The script verifies structure and path-derived risk rather than prose accuracy, so human review still confirms the content.

## Alternatives

| Option                    | Why not                                                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Free-form PR descriptions | Unstructured descriptions hide risk, revert steps and missing tests, forcing reviewers to read every diff line first. |

## References

- #195: pull request header check and workflow integration.
- [`scripts/pr-header.ts`](/scripts/pr-header.ts): `checkPrHeader`, `riskOf`, `HIGH`, `parseIntroducedBy` and `tier` CLI.
- [`scripts/pr-header.test.ts`](/scripts/pr-header.test.ts): header validation and tier calculation tests.
- [`.github/PULL_REQUEST_TEMPLATE.md`](/.github/PULL_REQUEST_TEMPLATE.md): canonical pull request template.
- [`.github/workflows/ci.yml`](/.github/workflows/ci.yml) and [`.github/workflows/pr-header.yml`](/.github/workflows/pr-header.yml): CI and edited-PR checks.
- [`.github/CONTRIBUTING.md`](/.github/CONTRIBUTING.md): pull request header rules.
