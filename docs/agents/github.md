# GitHub issues and pull requests

Every issue and pull request starts from what the repository already holds. Read it with the GitHub CLI before writing anything, so the team never tracks the same work twice and two changes never undo each other.

Contents:

1.  [Before opening an issue](#before-opening-an-issue)
1.  [Assign and label every issue](#assign-and-label-every-issue)
1.  [Give every issue a milestone](#give-every-issue-a-milestone)
1.  [Link sub-issues and blockers](#link-sub-issues-and-blockers)
1.  [Before opening a pull request](#before-opening-a-pull-request)

## Before opening an issue

Search open and closed issues and pull requests for the same problem. Search by the page, the area, the file and the words a user would use, not only by your planned title:

```bash
gh issue list --state all --search "<keywords>" --limit 50
gh pr list --state all --search "<keywords>" --limit 50
```

Read every plausible match with `gh issue view <number> --json title,body,labels,comments` or `gh pr view <number> --json title,body,comments`, which return the body and the comments together (with `--comments` instead, piped as an agent runs it, `gh` prints the comments alone). Then decide:

- **Duplicate:** do not open a new issue. Add what is new as a comment on the existing one.
- **Overlap:** your issue touches the same area, files or behaviour as another. Open yours and say how they relate, for example "Builds on #52" or "Must land after #55".
- **Conflict:** your issue contradicts another's plan, for example both redesign the forecast differently. Say so in both issues and settle it with the human before anyone builds either.

## Assign and label every issue

Open every issue with an owner, a `type:` label and an `area:` label, so the open list always says who holds what and where it belongs:

```bash
gh issue create --assignee <login> --label "type:<type>" --label "area:<area>" ...
```

Pick the person who will do the work: whoever has an open pull request for it, else whoever wrote most of the code it touches (`git log --format=%an -- <path>`). When unsure, assign yourself or the human you work for.

## Give every issue a milestone

Open every issue in a milestone, so the open list always says when the work is due:

```bash
gh api repos/{owner}/{repo}/milestones --jq '.[].title'
gh issue create --milestone "<title>" ...
```

Pick `Finalist Presentation` (due 15 Dec 2026) when the issue serves the finalist presentation, or `After Presentation` when it does not gate it. When unsure, ask the human: a wrong milestone hides work from the plan it belongs to.

## Link sub-issues and blockers

Use GitHub's native sub-issues and issue dependencies when one issue genuinely splits or blocks another, instead of duplicating the link in prose:

```bash
gh issue create --parent <parent> ...
gh issue edit <parent> --add-sub-issue <child>
blocker_id=$(gh api repos/<owner>/<repo>/issues/<blocker> --jq .id)
gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id="$blocker_id"
```

## Before opening a pull request

List the open pull requests and compare the files each one touches with yours:

```bash
gh pr list --state open
gh pr view <number> --json files --jq '.files[].path'
git diff --name-only origin/main...HEAD
```

- When another open pull request changes the same files, name it in your description and agree the merge order. Rebase after it lands.
- Link the issues your change affects: `Closes #52` for the one it finishes, `Refs #56` for any it touches. Update an issue whose plan your change alters. If the pull request touches a suggestion from issue #75, follow `docs/agents/suggestions.md` and post the Fix Update comment in #75 as soon as the pull request opens.
