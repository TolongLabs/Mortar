# 0045. The Guided Tour tells one booking's story across all four desks, on a practice copy in the browser

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

A tour per role listed the buttons on one desk's pages, so nobody saw how the desks hand a booking on, which is what Mortar is for. Those tours ran on the shared demo data, so what they showed depended on what earlier visitors did. A first-time viewer, such as an interviewer or a new member of staff, needs the whole path from booking to signed SPA in one sitting. Showing a real change, such as a person confirming a reading, needs data that can move without touching anyone's work.

## Decision

Take A Guided Tour runs one scripted story, Lim Wei Keat's B-15-08, through the Sales, Loans, Legal and Manager desks, the same for every profile. While it runs, the real app leaves the page and `TourStage` draws the real pages from a practice copy built in the browser, with a practice server behind `request()` in `frontend/src/lib/api.ts`. Ending the tour, or reloading, throws the copy away.

## Consequences

- The booking moves through Mortar's own rules and pages, so the tour shows what the app does today, and `tourAnchors.test.tsx` fails when a step's target leaves its page.
- Nothing the tour does reaches Mortar's API, a session or this browser's saved data, and every visitor sees the same story.
- A page the story visits that makes a new call needs a practice answer, or the tour logs an error and `scripts/demo/tour-walk.mjs` fails.
- The tour shows no live AI: readings are scripted, and so are the four questions the story asks Mortar AI, with every figure and drawing from core functions on the practice copy.
- A person new to one desk takes the whole story, with no shorter tour of their own pages.

## Alternatives

| Option                            | Why not                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------- |
| One tour per role                 | Nobody saw how the desks hand a booking on.                                              |
| The same story on the shared demo | Earlier visitors change it, and confirming a reading would write to the shared database. |
| Screenshots or a recorded video   | They go stale with every page change, and the person cannot press the real button.       |

## References

- #620: the story, its rules and the first-time tester walk.
- #56, #278, #404 and #436: the role tours this replaces.
- [`docs/architecture/frontend.md`](/docs/architecture/frontend.md#the-tour): how the tour is built.
