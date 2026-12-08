# 0005. Staff keep external outreach in existing buyer, banker and solicitor channels

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Buyers, sales agents, panel bankers and panel solicitors communicate over WhatsApp, email and phone calls in English, Malay, Mandarin and mixed Manglish. Automating outbound WhatsApp or email sends from Mortar would introduce messaging API dependencies, delivery liability and compliance risk for an internal tracking tool. External partners also have no need to log into an internal developer portal.

## Decision

Mortar acts strictly as an internal staff tool and leaves all outbound communication in the channels staff already use. Staff paste incoming messages or upload documents into Mortar for tracking and classification, while contacting buyers, bankers and solicitors themselves outside the app.

## Consequences

- Panel bankers, solicitors and buyers need no Mortar accounts or portal onboarding.
- Mortar sends zero automated WhatsApp, SMS or email messages, keeping external tone and timing under staff judgement.
- Incoming replies must be pasted into a case or uploaded as documents unless a future messaging webhook is added.

## Alternatives

| Option                                     | Why not                                                                                         |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Automated WhatsApp or email chasing        | Unsupervised outreach risks damaging buyer and banker relationships and adds integration scope. |
| External portals for buyers and solicitors | External partner logins create onboarding friction without solving internal follow-up gaps.     |

## References

- [`docs/PRD.md`](/docs/PRD.md): Out Of Scope autonomous communication exclusion.
- [`docs/PRODUCT.md`](/docs/PRODUCT.md): internal-only staff boundary under Target Users and boundaries.
- [`server/src/app.ts`](/server/src/app.ts): internal message logging (`POST /api/messages`) with no outbound messaging routes.
