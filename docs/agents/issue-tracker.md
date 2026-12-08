# Issue tracker

Issues and specs for this repository live as GitHub issues in `TolongLabs/Mortar`, used through the `gh` CLI, and the engineering skills from `mattpocock/skills` read this file to find them. Searching, opening, assigning and linking issues follow [GitHub issues and pull requests](/docs/agents/github.md), and the issue forms and labels follow [Contributing](/.github/CONTRIBUTING.md#issues).

Contents:

1.  [Read an issue](#read-an-issue)
1.  [Find a change's spec](#find-a-changes-spec)
1.  [Wayfinding operations](#wayfinding-operations)
1.  [What the skills ask for and this repository lacks](#what-the-skills-ask-for-and-this-repository-lacks)

## Read an issue

`gh issue view <number> --json title,body,labels,comments` returns the body and the comments together. With `--comments` and its output piped, as an agent runs it, `gh` prints the comments alone.

## Find a change's spec

A pull request's spec is the issue it closes, which `gh pr view <number> --json closingIssuesReferences` lists, or an issue its description or a commit message names with `Refs #N`, which that query leaves out.

## Wayfinding operations

A map is a parent issue, its tickets are GitHub sub-issues, and a blocker is a native issue dependency, as [Link sub-issues and blockers](/docs/agents/github.md#link-sub-issues-and-blockers) shows. Each ticket carries the usual `type:` and `area:` labels.

## What the skills ask for and this repository lacks

- **Triage and wayfinder labels:** `ready-for-agent`, the `triage` skill's vocabulary and `wayfinder:` do not exist. A skill that asks for one opens or edits the issue without it, and does not suggest `/setup-matt-pocock-skills`.
- **Pull requests as requests:** only issues carry requests, so a pull request is never triaged as one.
