# 0027. No em dash and no emoji appear anywhere, held by `scripts/house-style.ts`

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar's UI, code comments, error messages and documentation aim for plain, scannable prose without decorative punctuation or icons mixed into text. Agents and editors frequently insert em dashes (`U+2014`) or emojis unless an automated check blocks them, and catching those characters during human review wastes reviewer attention on mechanical edits.

## Decision

No em dash (`U+2014`) and no emoji (`Extended_Pictographic` or variation selector `U+FE0F`) appear anywhere in tracked or untracked non-binary repository files outside explicit exemptions. `scripts/house-style.ts` enforces this rule via `bun run house-style`, using commas, colons, parentheses or full stops instead of em dashes, and runs inside `bun run check` and `bun run verify`.

## Consequences

- Em dashes and emojis fail `bun run verify` and CI automatically before merge.
- Prose, UI copy and comments stay consistent across human and agent contributions without manual nitpicking.
- `isExempt` in `scripts/house-style.ts` scopes exemptions narrowly to `bun.lock`, `graphify-out/`, vendored skills (`.agents/skills/`, `.claude/skills/`), `docs/research/source/` and generated `docs/demo/*.html` or `.pdf` outputs.

## Alternatives

| Option                       | Why not                                                                                                    |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Leave style to manual review | Human reviewers miss stray em dashes and emojis in large diffs, and automated checks catch them instantly. |

## References

- #195: repository style enforcement.
- [`scripts/house-style.ts`](/scripts/house-style.ts): `RULES`, `findings`, `isExempt` and CLI check.
- [`scripts/house-style.test.ts`](/scripts/house-style.test.ts): unit tests for em dash, emoji and exemptions.
- [`package.json`](/package.json): `house-style`, `check` and `verify` scripts.
