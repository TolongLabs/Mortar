# 0051. A saved Mortar AI thread is a private working note, not a record of the sale

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff expect Today and booking threads with Mortar AI to still be there after a refresh, as in the chat apps they know. A thread quotes buyer names and amounts, and the case it quotes can later be deleted or handed to another desk. Bookings that became transactions are kept for 7 years, and personal data is otherwise kept no longer than needed. What a person decided is already recorded as a confirmed event or a decided proposal.

## Decision

Mortar keeps one Today thread per profile and Malaysian day and one thread per profile and booking, for the profile that wrote them and nobody else, as working notes outside the 7-year records. Both the Mortar AI page and the Ask Mortar AI window share those threads: Ask uses Today off a booking page and the booking's thread on one. Each turn carries the bookings it depends on, which are checked again at every read and delete their threads and turns when deleted, and a thread unused for 90 days is deleted. The owner of a thread can also read it out as JSONL through `GET /api/assistant/chats/:id/jsonl`.

## Consequences

- A new booking request recognized by the composer opens a local review. When a pasted block or an attached sheet looks like one booking, ask before opening the review. The browser reads the file and keeps recognised booking details out of the assistant and the saved thread. The existing import route records the booking after a person confirms it.

- A Manager cannot open a colleague's thread, so a thread is no audit trail of what was asked.
- There are no titles and no rename; each thread is identified by its Malaysian day or its booking.
- Deleting a thread removes no confirmed event, proposal or booking record.
- Losing access to a booking closes its booking thread (404 and omitted from the list) and withholds any turn that depends on it; regaining access opens them again.
- An analysis, and an answer from `get_forecast_summary`, depends on every booking behind its figures, named in it or not, so losing any one of them withholds it and the later turns the model wrote with it in view. The project-wide signing history is not one of those figures: every desk already sees it on Forecast, whichever bookings it may open.
- A total that names no booking stays after the person loses a booking counted in it: the matches past the limit of `find_bookings`, the counts and the rows left out of `get_my_queue`, every sale in `count_sales` and every booking in `show_forecast_chart`. A total holds no buyer detail, and recording every counted booking would withhold most answers from Loan and Legal, whose bookings leave their list as they move on. A booking that `find_bookings` or `get_my_queue` lists is named, so the turn depends on it. `get_forecast_summary` stays under the stricter rule above, because its result names bookings beside its totals.
- A thread holds no IC, phone, email, account number, address or long unlabelled number, reusing `mask-turn.ts`'s `restore` rule and then reading the text again for long numbers and streets. Names and amounts stay. Both passes match patterns, so a detail written in a shape neither knows can still be stored. `reading` and `bank_email` blocks store ids only and never hold message or email text; `next_step` blocks and `suggestions` are scrubbed with the same rules and withheld with the turn when access to a dependent booking is lost.
- A thread holds 100 turns, the oldest making room, and a profile holds 100 threads, the least recently used one making room.
- Delete Demo Data clears every saved thread, a thread about a visitor-created booking included, and leaves visitor bookings untouched unless `includeAdded` is exactly `true`.
- Opening or reading a thread as JSONL after 90 unused days returns 404 and never revives it.
- `GET /api/assistant/chats/:id/jsonl` reads the same turns through the same access check, withholding, masking and live proposal states as `GET /api/assistant/chats/:id`, with no second store.
- A question the server could not save shows `Not Saved` on that turn in both the page and Ask.
- The demo has no passwords, so whoever picks a profile reads that profile's threads.

## Alternatives

| Option                                 | Why not                                                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Free-form chats with titles            | Titles can repeat booking names outside a turn's guard and add rename state that day and booking keys omit.    |
| Keep threads in the browser            | Everyone on that browser shares them, and no booking deletion or access change reaches them.                   |
| Treat a thread as a 7-year record      | It records no money and no decision, and it would keep personal data longer than its purpose needs.            |
| Redact a lost booking's words in place | Free text has no reliable boundary between one booking and another, so the whole turn goes or is withheld.     |
| Tie every total to each booking in it  | Loan and Legal would lose most saved answers as their bookings move on, to protect a number that names nobody. |
| Delete old threads on a timer          | A timer keeps the database awake.                                                                              |

## References

- #751: the chat page. #757: the store and routes. #831: totals that name no booking.
- [`docs/architecture/security-privacy.md`](/docs/architecture/security-privacy.md#data-retention): retention.
