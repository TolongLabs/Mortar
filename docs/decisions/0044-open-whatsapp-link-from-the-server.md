# 0044. The Open WhatsApp link is a server redirect that holds the phone number and the message

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff copy the one message for everything missing and paste it into WhatsApp. A link that opens the chat saves a step, but a `wa.me` link carries the buyer's phone number and the text. The browser only ever holds a masked phone, and a phone number in a URL can reach history, logs and referrers.

## Decision

The dialog links to `GET /api/bookings/:id/whatsapp`, and the server, behind the session and booking access, builds the message from the booking and redirects to `wa.me` with no referrer and no caching. Mortar's own page never holds the phone, and its link carries only `kind` and `lang`. The redirect hands the number and the text to WhatsApp, in the tab the person opened. Mortar records nothing as sent.

## Consequences

- The snapshot keeps masking the phone, and no log or error carries the number or the message.
- Only the buyer can be reached; a banker or solicitor has no link.
- The link sends the unedited message, so an edited message must be copied by hand.
- Only the server knows whether the number can be used. When it cannot, the new tab shows a short page in plain words.
- A number WhatsApp does not know opens a chat WhatsApp itself reports.

## Alternatives

| Option                                             | Why not                                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Build the `wa.me` link in the browser              | The raw phone and the text would sit in the page and its URL.                                     |
| Copy only, no link                                 | Safe, but one more step for staff on every message.                                               |
| Send through the WhatsApp Business API from Mortar | Mortar sends nothing; a gateway answers in linked groups ([0047](0047-whatsapp-group-intake.md)). |

## References

- [`docs/architecture/api.md`](/docs/architecture/api.md): the route, its checks and its headers.
- [`docs/USER-GUIDE.md`](/docs/USER-GUIDE.md): what staff see in the dialog.
