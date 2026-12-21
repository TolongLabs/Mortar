# 0018. Mortar AI keeps Jev classification separate from question answering, on a swappable provider

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar needs AI in two very different roles: turning messy buyer, banker and solicitor messages into typed updates and rankings inside a tight 3-second budget, and answering open-ended staff questions across the live portfolio in prose. Treating one general-purpose LLM as an interchangeable engine for both tasks would blur structured event typing with conversational answers, expose write proposals directly from chat, and add latency to case ingestion.

A developer holding real buyer data may also need every AI call to stay on a model it hosts itself, while the demo runs on a cloud API. Each engine must move between the two by configuration alone.

## Decision

Mortar AI keeps two separate engines on the server: Jev (`packages/jev/src/service.ts`, via TypeSafe `systemOne` or a configured local proxy in `server/src/index.ts`) performs typed message extraction, next-action suggestions, buyer signals and playbook ranking with a 3-second timeout and database caching (`jev_answers`), while a chat model handles conversational questions in Ask Mortar AI under a 30-second deadline with zero write access, and backs up the document reader.

The chat model sits behind one seam, `callModel` in `server/src/assistant/model.ts`, with three adapters: Google Gemini (`gemini.ts`, the default), Anthropic (`anthropic.ts`, [0049](0049-claude-haiku-native-provider.md)) and any endpoint that speaks the OpenAI-compatible chat completions format (`openai.ts`), which hosted services and self-hosted model servers both serve. `AI_PROVIDER` picks the adapter at boot, with `AI_BASE_URL`, `AI_MODEL` and `AI_API_KEY`; unset, the server runs Gemini on `GEMINI_API_KEY` and `GEMINI_MODEL` as before. The tool declarations, guardrails, prompt, masking and the `ai: true` cap on document proposals are shared by every adapter, so changing the provider changes who answers and nothing about what the answer may do.

## Consequences

- Message classification uses deterministic typed schemas (`packages/jev/src/jobs.ts`) with exact-hash caching and offline cache fallbacks (`server/fixtures/jev-cache.json`).
- Ask Mortar AI stays strictly read-only and cannot create events, alter bookings or bypass human confirmation.
- Every engine credential (`TYPESAFE_API_KEY`, `JEV_PROXY_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `AI_API_KEY`) stays server-side and never reaches the browser. `GET /api/health` names the chat provider and model, never its key or address.
- `AI_BASE_URL` must be https, or http on localhost only, and the server refuses to start otherwise, so a key and masked document text never cross a network in the clear.
- Both engines can run on a self-hosted model: Jev through `JEV_PROXY_URL`, and the chat model through `AI_PROVIDER=openai-compatible`.
- The adapter shapes are Gemini's, so another provider is another adapter that translates to and from them.
- Maintaining two integrations requires separate health reporting and fallback paths when keys are absent.

## Alternatives

| Option                                    | Why not                                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Use Gemini alone for extraction and Q&A   | Unifying both loses Jev's typed classification contracts, hash cache and 3-second latency budget.            |
| Let Ask Mortar AI propose or write events | Mixing Q&A with case mutations blurs read-only exploration with human-confirmed record keeping.              |
| Keep the chat model fixed to Gemini       | A deployment that must keep data on its own model could not run Ask Mortar AI or the document backup at all. |
| Add a provider SDK or a gateway library   | Three `fetch` adapters cover Gemini, Anthropic and every OpenAI-compatible server with no new dependency.    |

## References

- [`docs/PRD.md`](/docs/PRD.md): Mortar AI two-engine architecture under Goals And Non-Goals.
- [`docs/TRD.md`](/docs/TRD.md): Server-Side Intelligence and Grounded Operational Assistant.
- [`docs/agents/notes.md`](/docs/agents/notes.md): Mortar AI engine split under Gotchas.
- [`packages/jev/src/service.ts`](/packages/jev/src/service.ts): `createJevService` and fallback ladder.
- [`server/src/index.ts`](/server/src/index.ts): Jev and chat model server wiring, and the `AI_*` boot checks.
- [`server/src/assistant/model.ts`](/server/src/assistant/model.ts): the provider seam, `modelTarget` and `callModel`.
