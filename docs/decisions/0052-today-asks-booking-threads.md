# 0052. Today reads and asks the booking threads Mortar saves, one level deep and read-only

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff keep one Today thread and one thread for each booking, and what was said in one was out of reach from the other. They want Today to look across them, such as asking each stalled booking's thread what is missing. A thread holds buyer names, its access follows the booking, and its words can carry an instruction someone else wrote. Asking several threads also multiplies the time and the cost of one question.

## Decision

A question in a saved Today thread can list, read and ask the person's own saved booking threads. An asked thread answers with its own history and read-only tools, keeps the turn, and can reach no other thread. One question asks at most 3 threads, side by side, under one deadline.

## Consequences

- Access, withholding, masking and deletion stay the rules of [ADR 0051](0051-saved-mortar-ai-chats.md), and Today's turn is withheld when any booking behind a thread's answer is lost.
- Every change is still proposed in the thread the person is in, on a card they see there.
- A question that asks threads can take 45 s in place of 30 s, and uses up to 4 of the server's 300 answers a day.
- Today keeps its own copy of a thread's answer, so deleting that thread leaves the copy in Today.
- A question for more than 3 bookings is answered in part, and Today names the ones left out.

## Alternatives

| Option                                         | Why not                                                                                                                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Anthropic's message threads                    | They keep one conversation on Anthropic's servers and link none, outside Mortar's access checks and deletion, for one provider. |
| Session threads of a hosted agent              | They would move the tool loop, the masking and the saved turns out of Mortar's server.                                          |
| Threads that can ask other threads             | The cost and time have no small bound, and one thread's untrusted text could steer another.                                     |
| Asked threads that can propose changes         | The card would wait in a thread the person is not looking at.                                                                   |
| Count each asked thread as a question a minute | Two questions that ask 3 threads would lock the person out for the rest of the minute.                                          |

## References

- #850: the request. #751: the chat page.
- [`docs/architecture/mortar-ai.md`](/docs/architecture/mortar-ai.md#today-and-the-booking-threads): the tools, bounds and block.
- `server/src/assistant/threads.ts`: the code.
