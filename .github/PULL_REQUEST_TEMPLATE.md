<!--
Squash-merge into main, then delete the branch, once the human says so:
  gh pr merge --squash --delete-branch
Keep this body tight. The diff carries the detail; this carries the intent.
scripts/pr-header.ts checks Summary and What Changed in CI, and computes the Risk tier.
Images go up with `gh pr create --body-file body.md --attach ./screenshot.png`, which rewrites the path. Synthetic data only.
-->

## Summary

<!-- One plain sentence for a reviewer: what is better now. -->

| Field             | Answer                                                                                                                                                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Risk**          | <!-- Low, Medium or High, as `bun scripts/pr-header.ts tier` computes it from the changed paths. -->                                                                                                                                           |
| **Review**        | <!-- Read or Skim. Read on High. -->                                                                                                                                                                                                           |
| **Action needed** | <!-- What you need from the reader, or None. -->                                                                                                                                                                                               |
| **Not tested**    | <!-- What was not exercised, or Nothing. -->                                                                                                                                                                                                   |
| **Door**          | <!-- One-way or two-way. -->                                                                                                                                                                                                                   |
| **Blast radius**  | <!-- What a bad merge reaches. -->                                                                                                                                                                                                             |
| **How to revert** | <!-- Medium or High: how to undo it after the merge, such as reverting the squash commit, and any data, setting or release to put back. -->                                                                                                    |
| **Start at**      | <!-- One or two files, and the real size without lockfiles.    -->                                                                                                                                                                             |
| **Introduced by** | <!-- Fix only: the #pull request that caused the bug, older than tracking, outside cause (a dependency, platform or requirement change) or not a bug (wording, hardening, new behaviour under a fix title). Delete on other pull requests. --> |

<!--
One visual, and text or diff sketches do not count:
- Logic: one diagram image, ![What the diagram shows](./diagram.svg)
- UI: a Before and After table of screenshots, one row per changed surface

  | Before | After&nbsp;&nbsp;&nbsp; |
  | --- | --- |
  | ![What it was](./before.png) | ![What it is now](./after.png) |

- Results: a results table
- Small fix: Visual: none, <reason>
-->

## What Changed

<!-- One or two sentences. What is true now that was not before. Add a short `diff` sketch when the code shows it best. -->

Closes #

## Why

<!-- The reason, not the mechanics. Skip if the linked issue already says it. -->

## Verification

<!-- How you know it works, on the real surface. Delete rows that do not apply. -->

- [ ] `bun run verify` is green
- [ ] Manually exercised the affected flow
- [ ] Checked open pull requests for overlapping files, and linked related issues
- [ ] If behaviour changed, the matching `docs/architecture/` file says what the code now does
- [ ] If this picks between options, its record in `docs/decisions/` is added or rewritten

<!-- Name the specific tests added or the manual steps taken, and anything not exercised: -->

## Buyer Data Checklist

<!-- Delete this whole section only if the diff touches none of server/, packages/core/src/profiles.ts, fixtures or an export. -->

- [ ] No real buyer data in code, fixtures, screenshots or logs
- [ ] No secret in a `VITE_*` variable or the frontend bundle
- [ ] Access still derives from the signed session and confirmed case data
- [ ] An AI output still needs a person to confirm it
- [ ] Database tests use `TEST_DATABASE_URL` only

## Notes For The Reviewer

<!-- Trade-offs taken, things deliberately left out, follow-up issues filed. Optional. -->
