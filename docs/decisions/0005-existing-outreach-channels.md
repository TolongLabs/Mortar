# 0005. Staff keep external outreach in existing buyer, banker and solicitor channels, and Mortar answers only in a linked WhatsApp group

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Buyers, sales agents, panel bankers and panel solicitors communicate over WhatsApp, email and phone calls in English, Malay, Mandarin and mixed Manglish. Automating outbound WhatsApp or email sends from Mortar would introduce messaging API dependencies, delivery liability and compliance risk for an internal tracking tool. External partners also have no need to log into an internal developer portal.

## Decision

Mortar acts as an internal staff tool and leaves outbound communication in the channels staff already use. Staff paste incoming messages or upload documents into Mortar for tracking and classification, while contacting buyers, bankers and solicitors themselves outside the app. The one exception is a linked WhatsApp group, where a gateway outside Mortar posts a reply built from facts Mortar's rules return ([0047](0047-whatsapp-group-intake.md)); Mortar itself sends nothing.

## Consequences

- Panel bankers, solicitors and buyers need no Mortar accounts or portal onboarding.
- Mortar sends zero WhatsApp, SMS or email messages. In a linked group the gateway answers only a file, a mention or a command, and never starts or chases a conversation.
- Incoming replies are pasted into a case or uploaded as documents, except a linked WhatsApp group, whose papers and messages arrive through one intake route.

## Alternatives

| Option                                     | Why not                                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Automated WhatsApp or email chasing        | Unsupervised outreach risks damaging buyer and banker relationships and adds integration scope.  |
| Silence in every group, with no reply      | A buyer who sends a paper hears nothing and sends it again, so a short answer is worth its risk. |
| External portals for buyers and solicitors | External partner logins create onboarding friction without solving internal follow-up gaps.      |

## References

- [`docs/PRD.md`](/docs/PRD.md): Out Of Scope autonomous communication exclusion.
- [`docs/PRODUCT.md`](/docs/PRODUCT.md): internal-only staff boundary under Target Users and boundaries.
- [`server/src/app.ts`](/server/src/app.ts): internal message logging (`POST /api/messages`) with no outbound messaging routes.
