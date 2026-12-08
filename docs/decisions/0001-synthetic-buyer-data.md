# 0001. Mortar holds synthetic buyer data only, with no real purchaser records

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar demonstrates booking-to-SPA workflows, message classification and AI question answering across public and shared environments. Storing real purchaser identities, identity card numbers or bank letters would trigger Personal Data Protection Act compliance duties and expose personal data through public profile switching or free-tier model calls. The prototype needs realistic Malaysian unit numbers, pricing and multilingual messages without identifying any real person or company.

## Decision

Mortar generates and stores synthetic buyer records, panel institutions and messages only, with zero real purchaser data in fixtures, screenshots or the database. The deterministic generator in `packages/core/src/sim/generate.ts` and `packages/core/src/sim/names.ts` uses fictional names, synthetic IC numbers (`000000-00-0001` format) and synthetic phone numbers (`+60 00-000 0001` format).

## Consequences

- Public demonstrations, screenshots and recordings carry no real personal data.
- Ask Mortar AI can call Gemini without a production Data Processing Agreement while only synthetic records exist.
- Switching to real buyer data later requires paid model tiers or Vertex AI, production authentication and setting `MORTAR_DEMO_RESET=off` in `server/src/index.ts`.
- Exported spreadsheets and server responses still mask buyer IC and phone fields as defensive hygiene.

## Alternatives

| Option                                     | Why not                                                                                               |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Anonymized historical developer exports    | Real transactions risk re-identification and still require consent before reaching external LLM APIs. |
| Production authentication before prototype | Identity infrastructure slows prototype validation while synthetic data avoids holding personal data. |

## References

- [`docs/PRD.md`](/docs/PRD.md): synthetic data scope and NFR-8 under Non-Functional Requirements.
- [`docs/TRD.md`](/docs/TRD.md): Simulation Method and Data Retention.
- [`packages/core/src/sim/names.ts`](/packages/core/src/sim/names.ts): fictional buyer names, banks, legal firms and project identity.
- [`packages/core/src/sim/generate.ts`](/packages/core/src/sim/generate.ts): deterministic seeded generator (`DEFAULT_SEED = 20260918`).
