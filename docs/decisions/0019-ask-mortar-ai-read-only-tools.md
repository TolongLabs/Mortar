# 0019. Ask Mortar AI reads the snapshot through five read-only tools and falls back to scripted answers

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff asking operational questions in Ask Mortar AI expect accurate counts, RM totals and booking citations that match Today, Bookings and Forecast. If the assistant answered from raw SQL, held write tools, or loaded un-scoped tables into the prompt, it could leak unauthorized bookings, hallucinate numbers, or fall victim to prompt injection inside pasted buyer messages. Without a live Gemini key or network reach, the assistant panel also still needs to answer common desk questions.

## Decision

`server/src/assistant/index.ts` runs `POST /api/assistant` with Google Gemini (`DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'`), scoping `db.snapshot()` to the session profile, capping tool loops at `MAX_TOOL_ROUNDS = 4` inside a shared 30-second budget, fencing message text as untrusted data, and exposing only five read-only tools in `server/src/assistant/tools.ts` (`find_bookings`, `get_case`, `get_my_queue`, `get_forecast_summary`, `search_playbooks`). The JSON assistant returns `503` with `fallback: true` when the key is missing, and `503` with an error message when a model call fails, so `AskPanel` falls back to the scripted `askBrain` engine in `packages/core/src/brain/index.ts`.

## Consequences

- Every booking citation, RM amount and count in an answer comes from the same `@mortar/core` derivations the UI renders.
- Citation links are filtered against `allowedBookingIds` returned by the profile's scoped snapshot, preventing cross-profile leaks.
- Ask Mortar AI stays functional offline or without `GEMINI_API_KEY` via deterministic scripted questions.
- Staff cannot ask Gemini questions outside the five read-only tool shapes or trigger mutations from chat.

## Alternatives

| Option                                    | Why not                                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Give the model direct SQL or write tools  | Unbounded queries risk bypassing profile boundaries, and write tools violate human confirmation. |
| Stuff the entire snapshot into the prompt | Large case logs bloat tokens, leak cross-profile data and invite prompt injection from messages. |
| Fail hard when Gemini is unavailable      | Returning an error instead of falling back to `askBrain` breaks Ask Mortar AI in offline demos.  |

## References

- #60: Ask Mortar AI intake.
- [`docs/TRD.md`](/docs/TRD.md): Grounded Operational Assistant and Assistant Service And Tools.
- [`docs/agents/notes.md`](/docs/agents/notes.md): Ask Mortar AI tools and fallback rules.
- [`server/src/assistant/index.ts`](/server/src/assistant/index.ts): `createAssistant`, `MAX_TOOL_ROUNDS` and citation filtering.
- [`server/src/assistant/tools.ts`](/server/src/assistant/tools.ts): `TOOL_NAMES` and read-only tool handlers.
- [`packages/core/src/brain/index.ts`](/packages/core/src/brain/index.ts): `askBrain` scripted fallback.
