# 0049. Mortar AI can run on Claude Haiku through its own Messages API adapter

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

The WhatsApp agent runs on `claude-haiku-5-5`, and one model for both means one set of behaviours to test and one provider's data terms to confirm. The OpenAI-compatible adapter sends a `temperature`, which this model refuses, and cannot hold an answer to a schema.

## Decision

`AI_PROVIDER=anthropic` sends every chat model call to the Claude API through `callAnthropic` (`server/src/assistant/anthropic.ts`), on `claude-haiku-5-5` unless `AI_MODEL` names another. It reads `ANTHROPIC_API_KEY` alone. Gemini stays the default, so the switch is one Render variable and so is the way back.

## Consequences

- Masking, tools, the prompt and approval rules are the callers', so they are the same on every provider.
- Each JSON caller passes its answer's schema instead of a flag. Anthropic enforces it; the caller's own checks still decide what is kept.
- `AI_API_KEY` and `GEMINI_API_KEY` are never sent to Anthropic, so a server with the provider switched and no Anthropic key falls back instead of failing on a wrong key.
- `AI_MODEL` applies to whichever provider is on, so it must be cleared or changed with `AI_PROVIDER`.
- The key's no-training terms are confirmed on #676 before the live site switches.

## Alternatives

| Option                                      | Why not                                                                                   |
| ------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Reach Claude through the compatible adapter | It sends a `temperature` the model refuses, and has no schema for JSON answers.           |
| Add the Anthropic SDK                       | One `fetch` call covers what the seam needs, with no new dependency.                      |
| Leave thinking on                           | It spends the shared 30-second deadline and the token cap on every turn of the tool loop. |

## References

- #720: the acceptance criteria.
- #676: the terms of each live AI key.
- [`docs/decisions/0018-separate-jev-and-gemini.md`](/docs/decisions/0018-separate-jev-and-gemini.md): the provider seam.
- [`docs/architecture/mortar-ai.md`](/docs/architecture/mortar-ai.md#provider): how each adapter translates a turn.
