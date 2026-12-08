# 0026. The Graphify graph is built locally and never committed

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Agents query a Graphify knowledge graph of the code before they grep. A committed `graphify-out/` rewrote thousands of lines of `graph.json` on every refresh, so two branches that both refreshed it conflicted, and every pull request carried a manual last step. The ruleset "main: pull requests only" lets nothing push to `main` outside a pull request, and the organization has deploy keys switched off, so a workflow cannot commit a rebuilt graph either. The graph holds code only, which makes a build free and repeatable.

## Decision

`graphify-out/` is gitignored. Each developer and agent builds the graph with `bun run graph` (`graphify update .`) after cloning and after pulling, with the pinned `graphifyy[sql]==0.9.71`. No workflow, hook or pull request carries the graph.

## Consequences

- A pull request holds only its own change, and the graph never conflicts.
- A build from an empty folder takes about 20 seconds and needs no model and no API key, because documents are in `.graphifyignore`.
- A fresh clone or worktree has no graph until `bun run graph` runs, so a machine without Graphify falls back to grep.
- Document relationships are not in the graph; the docs map in `docs/README.md` answers "which file holds this".

## Alternatives

| Option                                 | Why not                                                                                                   |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Commit the graph in every pull request | `graph.json` conflicts between branches, and each pull request needs a manual refresh as its last commit. |
| Rebuild it on `main` with a workflow   | The ruleset refuses the workflow's push, and a deploy key bypass is not available in this organization.   |
| Rebuild it in a local post-commit hook | It forces Graphify on every machine and slows every commit.                                               |

## References

- #195: the repository modernization that made this choice.
- [`docs/agents/graphify.md`](/docs/agents/graphify.md): how to query the graph, and the version pin.
- [`.graphifyignore`](/.graphifyignore): what the graph leaves out.
- [`.gitignore`](/.gitignore): where `graphify-out/` is ignored.
