# Track C: Demo And Pitch

Briefs for orchestrator C. Read `.claude/specs/finals-refinement.md` first: it holds the rules, the loop, the worker choice and the demo facts. Read `scripts/demo/README.md` and `docs/operations/demo-data.md` before any ticket here.

Contents:

1.  [Approach](#approach)
1.  [The Finals Path](#the-finals-path)
1.  [C2, Fixtures (#267)](#c2-fixtures-267)
1.  [C1, Smoke Path (#266)](#c1-smoke-path-266)
1.  [C3, Deck And Script (#268)](#c3-deck-and-script-268)
1.  [C5, Question Sheet And Backup Slides (#272)](#c5-question-sheet-and-backup-slides-272)
1.  [C4, Runbook And Rehearsal (#269)](#c4-runbook-and-rehearsal-269)

## Approach

The slot is 20 minutes of presentation and live demo, then 10 minutes of questions. The organisers advised spending most of it on the live demo. The presentation runs from the live site, so the build presented is the build last rehearsed.

Order: #267 first and at once. #266 as soon as Today, Case and Forecast are on `main`. #268 and #272 once the first `revamp` batch has deployed, so screenshots are real. #269 last.

The format to follow is the team's finals pack for the Kotak project. The gaps against it are listed on #268.

**Say only what the build supports.** A claim about the AI layer or the agent endpoint follows the table at the end of `finals-track-b.md`.

## The Finals Path

One path, used by the smoke test, the script and the rehearsals. Two profile switches at most.

| Beat | Profile            | Route                          | What happens                                                                                              | What it proves                                   |
| ---- | ------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 1    | `sales-nurul-aina` | `/chase`                       | Her own list opens. She opens the top row.                                                                | A sales admin knows who to chase, and why        |
| 2    | `sales-nurul-aina` | `/bookings/BK-9001`            | She pastes a banker's message through Add Update. Mortar AI proposes. She confirms. She copies a follow-up. | AI reads a message; a person confirms            |
| 3    | `legal-admin`      | `/legal`, then BK-9006         | The no-appointment queue. A solicitor's message names a date. He confirms it. The case moves to scheduled. | Three desks share one record                     |
| 4    | `manager`          | `/sales-chart`                 | The building. One walk into the unit BK-9006 holds, about 20 seconds.                                     | A held unit is real stock                        |
| 5    | `manager`          | `/forecast`                    | The one number, booked against expected, the one scenario, Copy Weekly Summary.                           | The number, and the change with a number attached |
| 6    | `manager`          | An MCP client, if #264 merged  | One question about stalled bookings, answered from Mortar.                                                | Agents read Mortar with the same limits          |

Beat 3 must not record BK-9006 as signed: the demo clock is 18 September and the appointment is later. Beat 6 is dropped whole if #264 has not merged or the client fails in rehearsal.

A document upload is not on the path unless #267 proves its fixture lands on the right booking. If it does, it replaces the follow-up copy in beat 2.

## C2, Fixtures (#267)

**Estimate:** half a day. **Builder:** the orchestrator confirms the facts; AgentRun changes the fixtures.

**Start at:** `scripts/make-document-fixtures.mjs`, `packages/core/src/fixtures/stories.ts`, `packages/core/src/documents/decide.ts`, `server/fixtures/jev-cache.json`, `docs/operations/demo-data.md`.

**Confirm first, and write the answers on the issue:**

1.  Does the sample offer letter name a bank that has an open application on the booking it belongs to? A static review said it names a bank with no application on that booking.
1.  What does BK-9006's solicitor message say, word for word, and what proposal does it produce?
1.  For BK-9001, which banker message produces which proposal?
1.  Does a confident document match update the booking at once, with no Confirm step? The script must not promise a Confirm screen that does not appear.

**Build:** change fixtures so that each beat of the finals path produces the outcome the table states. Write the exact text the driver pastes for beats 2 and 3 into `docs/demo/` as an input card. If a Jev answer for a new message is not in the cache, add it with `bun run jev:precompute` and say so.

**Must not change:** the forecast numbers the pitch quotes, unless the issue lists each number that moved. Synthetic formats: IC as `000000-00-XXXX`, phone as `+60 00-000 XXXX`.

**Verify:** after `bun run db:reset`, run beats 2 and 3 by hand locally and get the stated outcome twice in a row.

## C1, Smoke Path (#266)

**Estimate:** half a day. **Builder:** AgentRun writes it from the path table; the orchestrator runs it, because the sandbox cannot reach the live site. **Depends on:** #254, #255, #256 on `main`.

**Start at:** `scripts/demo/walk.mjs`, `scripts/demo/session.mjs`, `scripts/demo/README.md`.

**Today:** the walk is a filming script from September. It waits for a "Chase List" heading that is now "Today", clicks a per-card Create Task button that no longer exists, expects "Payslip Outstanding" text and a Legal heading that are gone, and seeds `mortar.persona` where the app reads `mortar.profile`.

**Build:**

1.  One script that takes a base address and walks beats 1 to 5.
1.  It signs in by `POST /api/session` and `localStorage['mortar.profile']`.
1.  It finds elements by role and name, or by a `data-testid` added for it, never by layout.
1.  After each beat it asserts state through the API as well as the screen: the case, the bank and the resulting stage.
1.  It leaves the data as it found it: undo what it confirmed, or run only against a build whose data is then reset. Say which in the README.
1.  It exits non-zero on the first failed beat and prints which beat.
1.  The filming-only steps move out or go.

**Must not change:** it never runs a destructive action against the live site without the reset that follows; it never needs a secret.

**Verify:** it passes locally after `bun run db:reset`. Break one beat on purpose (rename a button locally) and confirm it fails on that beat. Then run it against the live site and reset the demo data.

## C3, Deck And Script (#268)

**Estimate:** one day. **Builder:** the orchestrator, with the pitcher. Design work: no worker.

**Start at:** `docs/demo/mortar-pitch-deck.html`, `docs/demo/pitch-script.md`, the gap list on #268, and the Kotak finals pack the owner points to.

**Run of show:**

| Minutes | Part                                                                                         | Spoken words |
| ------- | -------------------------------------------------------------------------------------------- | ------------ |
| 1       | Who we are, and a question for the room                                                      | 130          |
| 12      | Live: the finals path                                                                        | 1,300        |
| 2       | Limits: where AI helps and where it is premature; prototype against production               | 260          |
| 3       | The 12-week pilot and the ask                                                                | 390          |
| 2       | Spare                                                                                        | 0            |

**Deck rules:**

1.  Every slide uses one frame: a section tag, a two-line headline with the second line highlighted, one hero number or diagram, and a takeaway bar.
1.  No slide carries more than 120 words.
1.  Every number shows its source and date, and is marked public, surveyed or simulated.
1.  Slides, in order: team; the problem with one hero number; who it is for; how it works in three steps; the demo cue with a QR code and a watch-for line; a comparison against what staff use today; the number slide; AI limits and the production path; the pilot; the close with the ask and QR codes.
1.  The This Week slide goes. The cover no longer says preliminary or October.
1.  Every screenshot is from the live revamped build.

**Script rules:**

1.  Every spoken line is written word for word, with a time range and a word count per slide, at 130 words a minute.
1.  One presenter speaks and faces the room. One driver works the laptop and says nothing. Nobody narrates clicks.
1.  Each demo beat lists the page, the driver's clicks in order, the presenter's lines and a time.
1.  A setup list for the 10 minutes before the slot, and the input card from #267.
1.  A written fallback for the walk-in, for Ask Mortar AI and for the agent endpoint.
1.  The opening asks the room a question. One beat lets a judge choose a booking or say when.
1.  Under each slide, a short "why it works" note and what to check before rehearsal.

**The ask, on the last slide:** one named coordinator, one mature project cohort, and Legal's access to signing evidence.

**Must not change:** no claim of cash, recovered revenue or a measured lift. The scenario is a planning assumption. Survey figures carry their sample of eight.

**Verify:** a timed read by the pitcher is 18 minutes or less. Every number in the script is traced to its source in a table at the end.

## C5, Question Sheet And Backup Slides (#272)

**Estimate:** half a day. **Builder:** the orchestrator drafts; fanout recon may gather facts with `file:line`. **Depends on:** #268.

**Build:**

1.  A sheet in `docs/demo/`: one sentence per answer and where to show it in the app, grouped by sales, finance, IT and the pilot. At least 30 questions.
1.  An answer that is not yet true starts with "not yet", then says what would make it true.
1.  A numbers-to-know table: every figure the team may quote, its source, and whether it is public, surveyed or simulated.
1.  Backup slides after the close: security and the production path; how the forecast is counted; the pilot design with its comparison group; the AI providers and the agent endpoint.
1.  The question list leaves the script, which links to the sheet.

**Questions that must be on it:**

- Why add this when the group already has an ERP rolling out?
- Staff still type every update in. Which job do they stop doing?
- Any visitor can pick Manager. How does real sign-in work?
- Can real buyer messages go in on Monday?
- Can Treasury use the expected-to-sign value for cash planning?
- How does the pilot prove extra signings and not just faster ones?
- What happens when the banker does not answer?
- Which record wins when the booking register and Mortar disagree?
- Does the pilot need a new AI vendor?
- When would you stop funding it?

**Verify:** one timed 10-minute drill with a teammate asking, recorded on the issue with the questions that went badly.

## C4, Runbook And Rehearsal (#269)

**Estimate:** half a day, plus the rehearsals. **Builder:** the orchestrator, with the whole team. **Depends on:** #266, #268.

**Build one page** under `docs/operations/`:

1.  **The day before:** the last merge, then the smoke path on the live site, then a full run. Record the commit.
1.  **Reset:** as Manager, Delete Demo Data, then Add Demo Data.
1.  **Protect:** set `MORTAR_DEMO_RESET=off` on Render at least one hour before the slot. It restarts the service; run the smoke path again after it.
1.  **Warm up:** open the site, ask Mortar AI one question, open the Building view and walk into the demo unit once.
1.  **Roll back:** how to redeploy the recorded commit on Render.
1.  **Fallbacks:** what the presenter says and the driver does when the site is slow, when Ask Mortar AI fails, when the 3D view is blank, and when the agent client fails.
1.  **Roles:** presenter, driver, and a third person on time and fallback.

**Rehearsals:** three timed full runs on the live site, one of them on a phone hotspot. After each, write on the issue the time, what broke, and the commit.

**Must not change:** nothing merges to `main` between the last full run and the slot. If something must, run the smoke path and one more full run after it.
