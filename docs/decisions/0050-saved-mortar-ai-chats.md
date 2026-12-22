# 0050. A saved Mortar AI chat is a private working note, not a record of the sale

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff expect a chat with Mortar AI to still be there after a refresh, as in the chat apps they know. A chat quotes buyer names and amounts, and the case it quotes can later be deleted or handed to another desk. Bookings that became transactions are kept for 7 years, and personal data is otherwise kept no longer than needed. What a person decided is already recorded as a confirmed event or a decided proposal.

## Decision

Mortar keeps a chat on the server for the profile that wrote it and nobody else, as a working note outside the 7-year records. Each turn carries the bookings it depends on, which are checked again at every read and take the turn with them when deleted, and a chat unused for 90 days is deleted.

## Consequences

- A Manager cannot open a colleague's chat, so a chat is no audit trail of what was asked.
- Deleting a chat removes no confirmed event, proposal or booking record.
- A handed-off booking hides its turns and the chat's title; getting the booking back shows them again.
- A chat holds no IC, phone, email or account number, as far as the masker and the dependent bookings' own numbers catch them. Names and amounts stay, or it could not be read.
- A chat holds 100 turns and then takes no more, and a profile holds 100 chats, the least recently used one making room.
- Delete Demo Data clears every saved chat, a chat about a visitor-created booking included.
- The demo has no passwords, so whoever picks a profile reads that profile's chats.

## Alternatives

| Option                                 | Why not                                                                                                    |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Keep chats in the browser              | Everyone on that browser shares them, and no booking deletion or access change reaches them.               |
| Treat a chat as a 7-year record        | It records no money and no decision, and it would keep personal data longer than its purpose needs.        |
| Redact a lost booking's words in place | Free text has no reliable boundary between one booking and another, so the whole turn goes or is withheld. |
| Delete old chats on a timer            | A timer keeps the database awake.                                                                          |

## References

- #751: the chat page. #757: the store and routes.
- [`docs/architecture/security-privacy.md`](/docs/architecture/security-privacy.md#data-retention): retention.
