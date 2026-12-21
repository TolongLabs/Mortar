# 0047. Mortar answers in linked WhatsApp groups: its rules own the facts, and a model outside Mortar words them

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Buyers send their papers in a WhatsApp group with the sales team, and staff then re-key each one by hand ([0005](0005-existing-outreach-channels.md)). A reply in that group has to be right about what was filed and what is still needed, and it must never carry a name, an IC number, an amount or a reason a file was held. A chat model words a reply well but cannot be trusted with the facts. WhatsApp's official business platform needs an approved business account, which a prototype does not have.

## Decision

`POST /api/intake/whatsapp` takes one linked group's papers and messages, files them by the rules an upload follows, and answers with the facts and a ready sentence built by rules in code. A gateway outside Mortar holds the WhatsApp session, and a model there may reword the sentence, never the facts; when its wording is missing or fails a check, the gateway posts Mortar's own sentence. The prototype connects through a normal WhatsApp account in groups of made-up buyers, and a real deployment would use the official business platform.

## Consequences

- A buyer's usual papers reach the booking with no re-keying, and every other file waits for a person.
- Mortar still sends nothing itself: the gateway posts the reply, and a bank offer or an SPA sent this way is never recorded without a person.
- The route is one write door with its own key, limited to the bookings listed for it, so a key that leaks reaches those bookings only.
- The buyer's text is kept on the booking with a WhatsApp label, and Mortar AI's reading of it waits for a person.
- The prototype connection can be banned by WhatsApp, so it runs on a spare number and on synthetic data only.

## Alternatives

| Option                                      | Why not                                                                                       |
| ------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Staff keep re-keying papers by hand         | It is the slow step this door removes.                                                        |
| A model decides what was filed and needed   | A model can name a person, state a wrong paper or promise a decision; rules cannot.           |
| WhatsApp's official business platform now   | It needs an approved business account and message templates that a prototype cannot get.      |
| Let the gateway write to the booking itself | The write rules would live in two places; this route is the only door and Mortar's rules run. |

## References

- #658: the route.
- [`docs/architecture/api.md`](/docs/architecture/api.md): the request, the answer and the errors.
- [`docs/operations/environments.md`](/docs/operations/environments.md): `WHATSAPP_INTAKE_KEY` and `WHATSAPP_BOOKINGS`.
- [`server/src/whatsapp.ts`](/server/src/whatsapp.ts) and [`packages/core/src/whatsappReply.ts`](/packages/core/src/whatsappReply.ts): the route and the sentences.
