# 0021. Playbook guidance requires a named reviewer, and question matching gates on query coverage

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff playbooks guide Loan and Legal admins on bank rejections, documents and legal rules, while scripted Ask Mortar AI matches typed staff questions against `ASK_QUESTIONS`. Seeded playbooks are illustrative drafts, so presenting unreviewed actions or limits as approved policy could mislead staff in front of bankers or solicitors. Meanwhile, MiniSearch keyword scoring alone allowed unrelated keyword-heavy prompts (such as "What is the weather") to outscore valid paraphrases.

## Decision

`playbookValidated` in `packages/core/src/jev.ts` requires both `status === 'approved'` and a non-empty `reviewer` name before a playbook's action and limits appear as validated guidance in What To Do or Ask Mortar AI's `search_playbooks`. For scripted question matching, `matchQuestion` in `packages/core/src/brain/index.ts` gates hits on `MIN_COVERAGE = 0.5` (share of query content words matched) alongside `MIN_SCORE = 5` and sorts by coverage before keyword score.

## Consequences

- Unreviewed seeded playbooks stay clearly illustrative until a named Loan or Legal reviewer approves them.
- Off-topic queries with one boosted keyword fail the 50% coverage gate instead of returning false-positive answers.
- Improving recall for a valid paraphrase means widening `tags` on the question rather than lowering `MIN_COVERAGE`.

## Alternatives

| Option                                      | Why not                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Treat seeded draft playbooks as approved    | Unverified bank or legal rules presented as policy erode staff trust if an example is wrong.      |
| Rank scripted questions by MiniSearch score | Boosted keywords let unrelated queries beat real paraphrases unless query coverage gates matches. |

## References

- [`docs/TRD.md`](/docs/TRD.md): `playbookValidated` and draft fixtures under Repository Layout.
- [`docs/agents/notes.md`](/docs/agents/notes.md): draft playbook validation and `MIN_COVERAGE` rules.
- [`packages/core/src/jev.ts`](/packages/core/src/jev.ts): `playbookValidated` and `searchPlaybooks`.
- [`packages/core/src/brain/index.ts`](/packages/core/src/brain/index.ts): `matchQuestion`, `MIN_COVERAGE` and `MIN_SCORE`.
