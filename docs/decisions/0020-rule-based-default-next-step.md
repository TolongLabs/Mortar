# 0020. Rule-based logic supplies the default next step, and a step What Works kept can take its place

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar shows a next step and a button that raises it on Overview, All Actions, Bookings, the case, Sales Chart and the Manager's queue. When two screens choose the step in different ways, one booking gets two open tasks for two people. Jev can be cached, unavailable or at odds with the confirmed case, so staff need one default that is always there. What Works can also find that another step gets more SPAs signed, and that only matters if the step then leads on every screen.

## Decision

`nextStepFor` in `frontend/src/components/case/nextStep.ts` takes the rule-based move from `ballInCourt` (`packages/core/src/ball.ts`) as `defaultStep`, and a differing Jev suggestion is only ever an `alternativeStep`. While What Works keeps the comparison, a booking that `offersComparison` covers leads with Compare Nearby Projects in place of Call The Buyer. The `NextAction` stays `call_buyer`, as it stays `escalate_legal` for Reschedule Missed SPA Signing.

## Consequences

- Every screen gives one booking the same step and owner, Overview's Suggested card puts a learned step before Mortar AI's, and a drop or an undo makes Call The Buyer the default again on all of them.
- An open Call The Buyer task for the same person still covers the step, so no second one is raised, and the database, the server and Mortar AI do not change. A case passed to another desk stays with that desk.
- A task already raised keeps its title after a drop or an undo, because a person chose to raise it.
- The kept step lives in one browser, whichever profile is signed in, and a second open tab follows it after a reload. Ask Mortar AI, Slack and connected agents read the server, so they still say Call The Buyer.
- `nextStepFor` reads the kept step from the store, so a screen that stays mounted while a sample runs would need `useKeptStep` to follow it. No screen does today.

## Alternatives

| Option                                          | Why not                                                                                                  |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Let Jev silently replace the default step       | Its suggestions differed between screens, raised duplicate tasks and bypassed confirmed stall rules.     |
| Hide Jev's suggestion entirely                  | Showing the differing suggestion beside the default lets staff weigh it.                                 |
| Add a `compare_nearby` action                   | It needs a database, server and Mortar AI change, and an open Call The Buyer task would no longer match. |
| Show the learned step as a second suggestion    | Two steps on one case bring back the choice this record removes.                                         |
| Pass the kept step through every screen's props | Six screens would each have to remember it, and one that forgot would disagree with the rest.            |

## References

- [#580](https://github.com/TolongLabs/Mortar/issues/580): the learned step and its acceptance criteria.
- [0043](/docs/decisions/0043-what-works-fair-test.md): how Mortar decides to keep a step.
- [`docs/agents/notes.md`](/docs/agents/notes.md): One next step per case under Gotchas.
- [`frontend/src/components/case/nextStep.ts`](/frontend/src/components/case/nextStep.ts): `nextStepFor` and `stepToTask`.
- [`frontend/src/components/case/__tests__/learnedStep.test.tsx`](/frontend/src/components/case/__tests__/learnedStep.test.tsx): every screen agrees, kept, dropped and undone.
