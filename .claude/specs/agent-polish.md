# WhatsApp Agent: Answers, Dashboard Layout And One Command

Refs #785. Three changes, one pull request each, merged in one window. Pass rules are written before the work.

## 1. Answers

Seen on 23 Dec in the external group, from the buyer's number:

| Message | Reply sent | Wanted |
| --- | --- | --- |
| "help me draft a message regarding these needed papers for my client" | "I can't draft messages", then the list | A short draft to copy, naming the four papers |
| "send me the last 4 digit IC number of case bk0133" | "I cannot help with that. The agent can answer you." | A clear no: no IC or personal detail here, and this booking's papers only |

Cause of the second: `papersAgree` reads "IC" in "I can't share IC numbers" as the paper IC Copy, so `checkReply` drops a
correct refusal (`paper-state`). In the internal group "the IC number for BK-9009" is dropped as `number-or-day`. The
fallback line then sends the person to the agent, who may be the one asking.

- Drafts: both groups, about papers only, built from this turn's facts. The bot writes text to copy and sends nothing.
- "IC number" and its Malay and Chinese forms are not a paper. The hiding of numbers does not change.
- The fallback refusal names no person.

Pass: a table of correct refusals and drafts, in three languages, all pass the checks; a reply that holds an IC, a phone
number, a wrong paper state or another booking is still dropped; both messages above, asked of the real model 5 times
each, get the wanted answer 5 of 5; the demo's own questions keep their answers.

## 2. Dashboard Layout

AIRA's shell, tokens and `docs/DESIGN.md` stay the authority. The Mortar pages stop using their own tables and rows.

| Page | Now | After |
| --- | --- | --- |
| Overview | Three cards in a grid made for five; the calendar floats in an empty card | Five cards: Service Health, WhatsApp, External, Internal, Activity |
| Chats | One long scroll with a line under every row | AIRA's Chat Settings: group header, tabs at the left (Members, Replies, Commands, Bookings, Fixed Rules), one panel |
| Phone | One narrow card in an empty page | Connection, beside the two groups it serves |
| Characters | Two page titles, and a card for one button | One title; Back To Default sits beside Review Changes |
| Memory | Lines between messages | Notes and recent messages as two panes, spaced rows |
| System | One tall empty card beside a short one | Two cards of one height |

- No divider lines inside a card. Space and tone separate rows, as in AIRA's directory.
- One tab style. The External and Internal switch shows only on a page it changes.
- Every existing control, message and state stays. No change to what the server accepts.

Pass: the existing browser tests pass with no assertion removed for behaviour; axe is clean; no sideways scroll at 1440
and 390 pixels, light and dark; a check fails when a divider line is added to a Mortar page; before and after pictures
of each page sit in the pull request.

## 3. One Command

`mortar-agent`, installed by `setup.sh`, works from any folder and from any user who may use sudo.

| Command | Does |
| --- | --- |
| `mortar-agent open` | Opens the dashboard, signed in |
| `mortar-agent login` | Prints a sign-in link |
| `mortar-agent status` | WhatsApp, the five parts, the version, updates on or held |
| `mortar-agent doctor`, `logs`, `reset` | As in `setup.sh`; logs hide numbers |
| `mortar-agent hold`, `resume` | Stops and starts automatic updates |

Pass: each command works on dev1 as the everyday user with no typed sudo; the empty-machine test installs and runs it.

## Limits

- Nothing touches the bridge, its image, the login or the group list, so WhatsApp never reconnects.
- The merges happen before the five practice runs, because the answers change what those runs prove.
- If a check fails and cannot be fixed, that part is not merged. The other parts do not wait for it.
