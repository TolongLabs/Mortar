# Git Workflow

Every change to this repository travels the same path: a branch, small commits, a pull request, a review, resolved
conversations, a rebase merge, and a deleted branch. Nothing reaches `main` any other way.

Names follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) everywhere they appear — commit
subjects, issue titles, and pull request titles — so that one glance at any of the three tells you what kind of change
it is.

Contents:

1. [The loop](#the-loop)
2. [Issues](#issues)
3. [Naming](#naming)
4. [What enforces what](#what-enforces-what)
5. [Secrets](#secrets)
6. [Setting it up](#setting-it-up)

## The Loop

1. **Branch.** `git switch -c <type>/<short-description>` off an up-to-date `main`.
2. **Commit small.** One reason to change per commit, and every commit builds on its own. A commit that needs the word
   "and" in its subject is two commits.
3. **Push the branch.** `git push -u origin HEAD`. Pushing to `main` is refused by the pre-push hook.
4. **Open a pull request.** `gh pr create --fill-first`, then check the title. Not `--fill`: on a branch with more than
   one commit that takes the title from the branch name, which the title check rejects. `--fill-first` takes it from the
   first commit, which may not describe the whole branch, so pass `--title` when it does not. The body follows
   `.github/pull_request_template.md`, and `scripts/pr-header.ts` checks it. Then set it to merge itself: `gh pr merge --auto --rebase --delete-branch`.
   GitHub merges it when every required check passes and every conversation is resolved, so nobody waits on CI.
5. **Review.** No approval is required (see the ruleset below). Review still looks at the diff and at the commit
   history, because the history is what lands.
6. **Resolve.** Every review conversation must be marked resolved before merging.
7. **Merge and delete.** Auto-merge rebase-merges, then the branch deletes itself. To hold a pull request back,
   run `gh pr merge --disable-auto`.

## Issues

Every issue has an assignee. Whoever opens it picks the right person; `.github/workflows/assign-issues.yml` only catches
a miss when an issue opens or reopens unassigned.

## Naming

### Commits

```text
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

The type is one of `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `style`, or `test`. The
scope is an optional noun naming the part of the codebase you touched, in parentheses. The description is a short summary
in the imperative, lower case, with no trailing period.

A breaking change takes a `!` before the colon, and explains itself in the body or in a `BREAKING CHANGE:` footer:

```text
feat(api)!: drop the v1 response envelope

BREAKING CHANGE: responses are now the bare object. Callers reading
`body.data` should read `body` instead.
```

### Branches

`<type>/<short-description>`, using the same types as commits — for example `fix/expired-refresh-tokens` or
`docs/git-workflow`. The branch name is not machine-checked; it is a courtesy to whoever reads the branch list.

### Issues and Pull Requests

Both use the commit format. An issue describes the change you want as though you were committing it:
`fix(auth): expired refresh tokens are accepted`. Neither becomes a commit subject: this repository rebase-merges, so
the commits land exactly as written and the pull request title is discarded. The title is linted anyway, because it is
what the pull request list, the notification, and the reviewer see first.

## What Enforces What

| Where                                            | What it blocks                                                    |
| ------------------------------------------------ | ----------------------------------------------------------------- |
| The `main` ruleset                               | A merge that skips a step of [the loop](#the-loop)                |
| `.husky/commit-msg`                              | A commit whose message is not conventional                        |
| `.husky/pre-push`                                | A push straight to the default branch                             |
| `.github/workflows/ci.yml` `check`               | A failing test, a type error, a lint error or an unformatted tree |
| `.github/workflows/ci.yml` `site`                | A site that does not build                                        |
| `.github/workflows/ci.yml` `scan`                | A secret in the history (gitleaks)                                |
| `.github/workflows/ci.yml` `image-build`, `qa-*` | An image that does not build, or does not install and run         |
| `.github/workflows/assign-issues.yml`            | An unassigned issue — assigns the author or owner                 |
| `.github/workflows/pr-header.yml`                | A pull request missing its header or visual                       |
| `.github/pull_request_template.md`               | Nothing; it reminds you                                           |
| `.github/ISSUE_TEMPLATE/`                        | Blank issues, and titles with no type                             |

The ruleset is what turns the workflows into merge gates. It is a repository setting rather than a file, it covers
`main`, and nobody is on its bypass list, admins included. A pull request merges only with:

- no approval: the maintainers' agents open and merge pull requests from one account, so a required approval would
  stop every merge (owner's decision, 17 Nov 2026);
- every review conversation resolved;
- a rebase merge, the only method it allows, onto a linear history;
- passing **check**, **site**, **scan**, **image**, **images-ok** and **PR header** checks. `deploy` is not
  required: it runs only on a push to `main`.

Commit messages are checked only by the local hook; no workflow lints them or the pull request title.

It also refuses a push straight to `main`, a force push, and deleting the branch.

The local hooks and the workflows share one rule set, `commitlint.config.mjs`, so they cannot drift apart. The hooks are
the fast feedback; the workflows are the part that cannot be skipped with `--no-verify`.

## Secrets

Always store secrets as
[GitHub secrets](https://docs.github.com/en/actions/concepts/security/secrets),
never in the repository: not in a commit, a pull request, an issue, or a workflow file. `.env` stays untracked, and only
`.env.example`, which holds placeholders, is committed. A workflow reads a secret as `${{ secrets.NAME }}`.

## Releases

This repository publishes no image and deploys nowhere: the agent's host builds its own image.
`tests/unit/no-publish.test.ts` keeps it so.

## Setting It Up

Local hooks install themselves:

```sh
bun install
```

The `graph` workflow refreshes the knowledge graph after changes land on
`main`. See [Graphify](../agents/graphify.md) for the bot pull request and local
refresh commands. To install the same Graphify version locally:

```sh
uv tool install 'graphifyy[sql]==0.9.71'
```

The repository settings and the `main` ruleset are applied once, by an admin. See
[Repository Setup](repo-setup.md).
