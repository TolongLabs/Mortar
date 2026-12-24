# 0053. Mortar AI may project and compose drawings, with every figure in them checked by code

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff ask Mortar AI to look ahead, compare and plan, and "I can't extrapolate" is no answer to a colleague. The day-30 forecast weighs only bookings already made, so it cannot reach six months. A chat model asked to extrapolate or to draw will write any number that reads well, and a drawing makes a wrong number look measured.

## Decision

On the web stream Mortar AI reasons, projects, plans and drafts within the team's work, and says what it assumed. `projectPace` works out every projection from confirmed history, and `composeFigures` draws a number only when a record tool gave it for this question or when code can work it out again from such numbers.

## Consequences

- A projection is the past pace carried on, with a range that widens, and is never called the forecast. It holds no trend and no season, because four months of history cannot show either.
- With under 60 days or 10 records, or at a desk whose bookings leave it as they move on, there is a reason instead of a projection.
- A row about a booking, a buyer, a unit, a month or a nearby project takes figures only from result lines that name it. Code cannot tell whether other words describe a figure rightly, so the answer still reads `Check Before Acting`.
- A what-if about the pace is worked out by code and named an assumption ([ADR 0054](/docs/decisions/0054-diagrams-documents-and-what-ifs.md)); any other what-if stays in words. So does a number from a buyer's message, a playbook, another thread or the question itself.
- Some honest drawings are refused, and the model says it in words instead.
- Slack, `POST /api/assistant`, MCP and the WhatsApp agent keep their own prompt and tools, and are never offered these.

## Alternatives

| Option                                        | Why not                                                                                              |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Let the model extrapolate in words            | Nobody could check the number, and two people asking would get two answers.                          |
| Fit a trend line                              | On the demo's four months it turns one busy December into a climb that never ends.                   |
| Stretch the day-30 forecast over more months  | It has no booking to weigh after the ones already made.                                              |
| Average whole calendar months                 | The month under way is either dropped or read as a slow one, and the result shifts with the date.    |
| Let the model draw any figure, with a warning | A warning under a chart does not make a wrong bar right.                                             |
| Add one fixed drawing for each question       | Each new question would wait for a release, and most of them are the same figures set out otherwise. |

## References

- #850: the owner's list.
- [`packages/core/src/projection.ts`](/packages/core/src/projection.ts): the method. [`server/src/assistant/figures.ts`](/server/src/assistant/figures.ts): the check.
- [Projections and composed drawings](/docs/architecture/mortar-ai.md#projections-and-composed-drawings).
