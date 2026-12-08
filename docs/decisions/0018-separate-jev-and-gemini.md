# 0018. Mortar AI keeps Jev classification separate from Gemini question answering

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar needs AI in two very different roles: turning messy buyer, banker and solicitor messages into typed updates and rankings inside a tight 3-second budget, and answering open-ended staff questions across the live portfolio in prose. Treating one general-purpose LLM as an interchangeable engine for both tasks would blur structured event typing with conversational answers, expose write proposals directly from chat, and add latency to case ingestion.

## Decision

Mortar AI keeps two separate engines on the server: Jev (`packages/jev/src/service.ts`, via TypeSafe `systemOne` or a configured local proxy in `server/src/index.ts`) performs typed message extraction, next-action suggestions, buyer signals and playbook ranking with a 3-second timeout and database caching (`jev_answers`), while Google Gemini (`server/src/assistant/`) handles conversational questions in Ask Mortar AI under a 30-second deadline with zero write access.

## Consequences

- Message classification uses deterministic typed schemas (`packages/jev/src/jobs.ts`) with exact-hash caching and offline cache fallbacks (`server/fixtures/jev-cache.json`).
- Ask Mortar AI stays strictly read-only and cannot create events, alter bookings or bypass human confirmation.
- Both engine credentials (`TYPESAFE_API_KEY`, `JEV_PROXY_KEY`, `GEMINI_API_KEY`) stay server-side and never reach the browser.
- Maintaining two integrations requires separate health reporting and fallback paths when keys are absent.

## Alternatives

| Option                                    | Why not                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Use Gemini alone for extraction and Q&A   | Unifying both loses Jev's typed classification contracts, hash cache and 3-second latency budget. |
| Let Ask Mortar AI propose or write events | Mixing Q&A with case mutations blurs read-only exploration with human-confirmed record keeping.   |

## References

- [`docs/PRD.md`](/docs/PRD.md): Mortar AI two-engine architecture under Goals And Non-Goals.
- [`docs/TRD.md`](/docs/TRD.md): Server-Side Intelligence and Grounded Operational Assistant.
- [`docs/agents/notes.md`](/docs/agents/notes.md): Mortar AI engine split under Gotchas.
- [`packages/jev/src/service.ts`](/packages/jev/src/service.ts): `createJevService` and fallback ladder.
- [`server/src/index.ts`](/server/src/index.ts): Jev and Gemini server wiring.
