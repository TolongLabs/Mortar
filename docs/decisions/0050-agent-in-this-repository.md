# 0050. The WhatsApp agent lives in this repository as its own package, and its host pulls what passed

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

The agent had a private repository, where GitHub's free plan neither runs its checks without a limit nor protects `main`. A teammate who does not code needs to change how the bot talks and see it live. The agent holds a WhatsApp session, a model key and scoped Mortar keys on one machine, so what reaches that machine matters.

## Decision

The agent's code is in `agent/`, with its own `package.json`, lockfiles, tools and image, and is not a Bun workspace. Its host reads this repository and installs a commit only after the `Agent` workflow passed for it on `main`. GitHub never runs code on the host.

## Consequences

- A wording change needs only a pull request on the GitHub website, with no issue and no header.
- A change under `agent/` does not redeploy the site, and a change elsewhere does not restart the bot.
- Mortar's lint, format, house style and floor guard skip `agent/`, whose own checks run in its workflow.
- Whatever passes on `main` can read the bot's keys and its WhatsApp session, so a merge there is a deploy.
- Code that both sides need is not shared: the two packages use different major versions of TypeScript and Vitest.

## Alternatives

| Option                                  | Why not                                                                                       |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| Keep the private repository             | Its checks stop at GitHub's monthly limit, and its `main` cannot be protected.                |
| Publish the agent in its own repository | A teammate would work in two places, and a change to both sides would need two pull requests. |
| Make the agent a Bun workspace          | One install would have to satisfy two major versions of the same tools.                       |
| Run a GitHub runner on the host         | A pull request to a public repository could run a stranger's code beside the bot's keys.      |

## References

- #785: the move and its pass rule.
- `.github/workflows/agent.yml` and `scripts/agent-lane.ts`: which tests a change needs.
- [`docs/decisions/0048-scoped-agent-read-keys.md`](/docs/decisions/0048-scoped-agent-read-keys.md): what the agent may read.
