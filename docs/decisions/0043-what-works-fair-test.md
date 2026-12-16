# 0043. Mortar keeps a next step only after a fair test on new bookings, with no approval and one Undo

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar suggests a next step but never finds out whether it helped. Past bookings alone mislead: staff give more help to buyers who were already keen, so a step that does nothing can look good. The record of who was keen is sometimes wrong, so sorting past bookings by it does not remove the problem. Simulated bookings can show a method that gets this right, because what is true in them is known.

## Decision

`runWhatWorks` studies four steps on past bookings, comparing buyers recorded as keen with each other and unsure with each other, then tries the best one on new bookings split into two groups by chance. It keeps the step only when the group asked to take it signed clearly more, and drops it otherwise, with no approval. The result stays in the visitor's browser, changes the suggested next step only, and Undo clears it.

## Consequences

- A step that only looked good is caught: over 1,000 runs of a sample where comparing does nothing, past bookings favoured it in 999 and the test kept it in 16.
- Small gains are missed: in trial versions a real gain of 10 points was kept in 46% of runs, and one of 5 points in 2%.
- It needs thousands of finished bookings, and the demo has 148, so it runs on simulated samples and says so.
- Sample 1's made-up buyers were changed once, because past bookings favoured comparing in only 633 of 1,000 runs and the trap rarely showed; the method did not change.
- The deciding function receives bookings and a way to try a step, never the rule hidden in a sample.

## Alternatives

| Option                                            | Why not                                                                                      |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Keep what looks best in past bookings             | It keeps a step that does nothing whenever staff chose it for keen buyers.                   |
| Count only the bookings where staff took the step | Staff choose whom to help, so the two groups stop being alike.                               |
| Ask a Manager to approve each result              | The step is only a suggestion a person still acts on, and Undo takes one click.              |
| Let Mortar AI judge what worked                   | The same inputs must give the same answer, and every figure on the screen must be traceable. |
| Store the result on the server                    | One visitor's run on simulated bookings would change what every other visitor sees.          |

## References

- #578: the method, the two samples and the pass marks.
- #579: the page.
- [`packages/core/src/whatWorks.ts`](/packages/core/src/whatWorks.ts): `runWhatWorks` and `learn`; the pass marks are in `whatWorks.test.ts`.
- [`docs/DESIGN.md`](/docs/DESIGN.md#what-works): how the page shows a result.
