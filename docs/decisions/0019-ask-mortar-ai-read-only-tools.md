# 0019. Ask Mortar AI requires separate approval for each proposed change

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff asking operational questions in Ask Mortar AI expect accurate counts, RM totals and booking citations that match Today, Bookings and Forecast. If the assistant answered from raw SQL, held write tools, or loaded un-scoped tables into the prompt, it could leak unauthorized bookings, hallucinate numbers, or fall victim to prompt injection inside pasted buyer messages. Without a live Gemini key or network reach, the assistant panel also still needs to answer common desk questions.

## Decision

Ask Mortar AI grounds answers in five scoped read tools, treats messages as untrusted data and falls back to scripted answers when the model is unavailable. With an actor, it may propose up to three changes per turn after checking the actor's access. Only the requester can approve each change once, through the same task or event route that staff use directly.

## Consequences

- Every booking citation, RM amount and count in an answer comes from the same `@mortar/core` derivations the UI renders.
- Citation links are filtered against `allowedBookingIds` returned by the profile's scoped snapshot, preventing cross-profile leaks.
- Ask Mortar AI stays functional offline or without `GEMINI_API_KEY` via deterministic scripted questions.
- Pending actions expire after ten minutes or at the next question in the same conversation, which for a saved thread is the thread, on any page load. Staff must ask again after expiry.
- The audit table records each decision and the route result. MCP remains read-only.

## Alternatives

| Option                                    | Why not                                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Keep chat entirely read-only              | Staff would have to re-enter each suggested change on another screen.                            |
| Give the model direct SQL or write tools  | Unbounded queries risk bypassing profile boundaries, and write tools violate human confirmation. |
| Stuff the entire snapshot into the prompt | Large case logs bloat tokens, leak cross-profile data and invite prompt injection from messages. |
| Fail hard when Gemini is unavailable      | Returning an error instead of falling back to `askBrain` breaks Ask Mortar AI in offline demos.  |

## References

- [#504](https://github.com/TolongLabs/Mortar/issues/504) and [approval handling](/server/src/assistant/actions.ts).
- #60: Ask Mortar AI intake.
- [`docs/TRD.md`](/docs/TRD.md): Grounded Operational Assistant and Assistant Service And Tools.
- [`docs/agents/notes.md`](/docs/agents/notes.md): Ask Mortar AI tools and fallback rules.
- [`server/src/assistant/index.ts`](/server/src/assistant/index.ts): `createAssistant`, `MAX_TOOL_ROUNDS` and citation filtering.
- [`server/src/assistant/tools.ts`](/server/src/assistant/tools.ts): `TOOL_NAMES` and read-only tool handlers.
- [`packages/core/src/brain/index.ts`](/packages/core/src/brain/index.ts): `askBrain` scripted fallback.
