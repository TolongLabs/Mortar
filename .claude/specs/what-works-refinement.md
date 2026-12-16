# What Works Refinement Pass

The build spec for the pass after the finalist presentation. It adds two things to Mortar, a comparison with nearby projects and a page where Mortar tests which next steps work, and makes the path through them easy to use. The parent issue is #575. Progress and questions go on the issues; this file holds the plan and the rules.

Contents:

1.  [Goal](#goal)
1.  [The Walk](#the-walk)
1.  [Decisions Already Made](#decisions-already-made)
1.  [Simplicity Rules](#simplicity-rules)
1.  [W1, The Story Booking (#576)](#w1-the-story-booking-576)
1.  [W2, Compare Nearby Projects (#577)](#w2-compare-nearby-projects-577)
1.  [W3, The What Works Engine (#578)](#w3-the-what-works-engine-578)
1.  [W4, The What Works Page (#579)](#w4-the-what-works-page-579)
1.  [W5, A Kept Step Leads The Case (#580)](#w5-a-kept-step-leads-the-case-580)
1.  [W6, One Clear Button On The Case Page (#581)](#w6-one-clear-button-on-the-case-page-581)
1.  [S1, A Person Confirms Every Signing (#582)](#s1-a-person-confirms-every-signing-582)
1.  [S2, An Update Goes To The Bank It Names (#583)](#s2-an-update-goes-to-the-bank-it-names-583)
1.  [S3, Kept Papers Have An End Date (#584)](#s3-kept-papers-have-an-end-date-584)
1.  [Order](#order)
1.  [Done](#done)
1.  [Out Of Scope](#out-of-scope)

## Goal

Mortar shows staff what to do next, but it never finds out whether that step helped. This pass closes the gap with one story: a booking goes quiet, the buyer says another project is cheaper, staff compare the projects nearby, and Mortar tests whether comparing gets more SPAs signed. It keeps the step or drops it by itself, and shows why.

## The Walk

Every ticket serves this walk. One person does it as Nurul Aina (Sales Admin), on fresh demo data, without typing, changing profile or editing an address.

| #   | Screen             | What the person does                          | What they see                                                                                   |
| --- | ------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1   | Overview           | Clicks **Review Reading** for BK-9004         | No update for 10 days, and Mortar AI's reading of the buyer's last message                      |
| 2   | Case, Lim Wei Keat | Clicks **Confirm**                            | The next step moves from the loan desk, Call The Banker, to Nurul, Call The Buyer               |
| 3   | Case               | Clicks **Compare Nearby Projects**            | Aster Heights beside three nearby projects, and one sentence that sums it up                    |
| 4   | Comparison         | Clicks **Copy Message**, then closes          | A message to the buyer is on the clipboard. Staff send it themselves                            |
| 5   | What Works         | Opens it from the sidebar, clicks **Sample 1** | Past bookings favoured comparing. A fair test did not: **Dropped**                              |
| 6   | What Works         | Clicks **Sample 2**                           | This time the fair test agrees: **Kept**                                                        |
| 7   | What Works         | Opens **How Mortar Learned This**             | What changed, why, how it was checked and what else was tried                                   |
| 8   | Case, Lim Wei Keat | Follows the link to the changed booking       | **Compare Nearby Projects** now leads his case, marked **Learned By Mortar**                    |

The trap comes first and the success second, so the walk ends on the change staff can see. The samples also work in the other order.

## Decisions Already Made

Settled for this pass. Only the owner changes one.

- **Simulated data is fine.** This is a prototype: it proves how a feature looks and behaves. Every simulated figure says so once on its screen.
- **Learning is automatic.** Mortar keeps or drops a step with no approval. A person can undo it.
- **Learning changes the suggested next step only.** It never records an event, approves a loan, signs an SPA, releases a unit or sends a message. Those stay with a person.
- **Nearby projects are made up.** Aster Heights is made up too, so real competitors beside it would mislead, and no source has given permission to reuse its data.
- **The learning is arithmetic, not AI.** The screen never says AI did it.
- **No date freeze.** Work ships when it is complete.

## Simplicity Rules

These are pass or fail for W1 to W6.

1.  **One coral button per screen.** It is the next thing to do.
1.  **New screens stay under 90 words** before anything is opened, not counting the sidebar.
1.  **No scrolling** to finish a walk step at 1280 x 720.
1.  **Plain words.** Screens never show: p-value, significance, arm, cohort, confounder, algorithm, model, dataset.
1.  **Reuse first.** Use the Hero Card, `CARD`, `StatusPill`, choice cards, dialogs and tokens in `docs/DESIGN.md`. No new colour, font, chart library or page pattern.
1.  **Explain on request.** Method and limits sit behind one labelled control. A problem is never hidden there.
1.  **Both modes, phone width and reduced motion** work, as `docs/DESIGN.md` requires.
1.  **The Guided Tour stays at 18 steps or fewer.** The Sales and Loan tours are already full, so a new step replaces one.

## W1, The Story Booking (#576)

**Start at:** `packages/core/src/fixtures/stories.ts` (BK-9004), `server/fixtures/jev-cache.json`, `frontend/src/components/overview/Suggested.tsx`.

**Today:** BK-9004, Lim Wei Keat, already holds the story: on 17 September he writes that a friend found a cheaper new project on the next street, with free furniture. But he was contacted on 12 September, so he does not read as quiet. Suggested shows the newest message first, so BK-9005 leads. The message is in Chinese, so some viewers cannot follow it.

**Build:**

1.  Move the confirmed `buyer_contacted` event and its message from 12 to 8 September, so the booking has no update for 10 days.
1.  Write the 17 September message in English with the same meaning: a friend is looking at the new launch on the next street, the price per sq ft is much cheaper, it includes furniture, and he is not sure whether to continue. His other messages stay in Chinese.
1.  Suggested orders readings by how long the booking has been quiet, longest first, and shows that as a pill: `No Update For 10 Days`. No special case for this booking.
1.  Run `bun run jev:precompute`. Check that the new message still reads as Buyer Hesitant, and that every saved answer for BK-9004 matches the new text.
1.  Update the tests that pin this story or its counts, such as `packages/core/src/sim.test.ts`. Nurul's No Update 10+ Days count goes up by one.

**Must not change:** the number of demo bookings, any other story, and the headline forecast figures (21 expected, 17 to 25 likely, 44% signed by day 30). If one moves, report it on the issue.

**After it merges:** Add Demo Data skips data that is already there, so the live demo needs Delete Demo Data, then Add Demo Data.

## W2, Compare Nearby Projects (#577)

**Start at:** `packages/core/src/followUp.ts`, `frontend/src/components/case-v2/NextStepCard.tsx`, `frontend/src/components/case-v2/CopyMessageDialog.tsx`, `frontend/src/components/sales-chart/UnitCard.tsx`, `packages/core/src/projectSettings.ts`.

Suggestion 44 in #75 asked for this.

**Build:**

1.  `packages/core/src/fixtures/nearbyProjects.ts`: three made-up projects, each with a name, distance, price, built-up size, ready date and whether furniture is included, plus the ready date for Aster Heights. Check each name with a web search, so none is a real project.
1.  `compareNearby(booking, settings)` in core returns the four rows and one sentence. The Aster Heights row uses the booking's own price and the size of the unit type closest in list price; a tie goes to the larger type. The booking does not record its size, so the row reads "About 950 sq ft". With no size in Settings, that row leaves out size and price per sq ft, and the sentence compares price.
1.  The sentence compares Aster Heights with the nearest project and states the result whichever way it falls. For example: "Meranti Row is about RM 19 less per sq ft, includes furniture, and is ready 24 months later." It never hides that the other project is cheaper.
1.  A dialog, **Compare Nearby Projects**: the sentence as the lead, a four-row table (Project, Distance, Price, Per Sq Ft, Ready, Furniture) with Aster Heights marked by the lavender selection tint, the line "Simulated projects" with an info icon beside it, and one coral button, **Copy Message**, in English or Bahasa Malaysia. The message uses the same facts and asks for a call.
1.  The info icon says where the data comes from: "Made-up projects for this demo. With permission, this could use the housing ministry's public project records." Use the existing Tooltip. It opens on hover, keyboard focus and tap. The words "Simulated projects" stay visible without it.
1.  It opens from the case's Next Step card, and from the unit card on Sales Chart for a unit whose booking the viewer may open.
1.  After Confirm on a reading, focus and view go to the Next Step card, not the timeline, so the new step is the next thing seen.

**When it is offered:** the booking is open, the buyer has an unanswered concern (`buyerConcern`), and the concern's recorded note is not `Reconsidering Finances`. A concern with no recorded reason counts, because a reading from Mortar AI carries none. Put this rule in core as one function, and add the note to `CaseSummary`, so every screen reads the same fact.

**Example data:**

| Project       | Distance | Price      | Size            | Per Sq Ft | Ready    | Furniture |
| ------------- | -------- | ---------- | --------------- | --------- | -------- | --------- |
| Aster Heights | Here     | RM 520,000 | About 950 sq ft | RM 547    | Dec 2027 | No        |
| Meranti Row   | 0.4 km   | RM 465,000 | 880 sq ft       | RM 528    | Dec 2029 | Yes       |
| Kelisa Walk   | 1.8 km   | RM 598,000 | 1,000 sq ft     | RM 598    | Mar 2028 | No        |
| Tanah Hijau   | 3.1 km   | RM 540,000 | 900 sq ft       | RM 600    | Jun 2028 | Yes       |

**Must not change:** Mortar sends nothing. Staff copy the message and send it.

## W3, The What Works Engine (#578)

**Start at:** `packages/core/src/sim/random.ts` (`createRng`). New: `packages/core/src/whatWorks.ts` and its test.

A pure function, `runWhatWorks(sample, run)`, in four steps:

1.  **Make** 2,000 finished bookings where the buyer said another project is cheaper, and 1,000 new ones. Half the buyers are keen and half unsure, and the record of which is wrong for 1 in 5.
1.  **Study** four steps on the older 1,200: compare nearby projects, call within 2 days, chase documents within 3 days, offer a second viewing. Compare buyers recorded as keen with each other, and unsure with each other (Mantel-Haenszel). A step passes with z above 2.5 there and above 1.645 on the newer 800. With more than one, take the highest first score.
1.  **Try** that step on new bookings, each put in one of two groups at random. Staff follow it 4 times in 5 in the first group. The second group carries on without it.
1.  **Decide.** Keep the step only when the first group signed clearly more: a pooled two-group z above 2, in that direction only. Count each booking in the group it was put in, followed or not. No clear difference, or worse, is dropped.

When no step passes the study, the result is **Nothing Stood Out** and nothing changes.

The two samples:

| Sample | What is hidden in it                                                                                                                 | Expected |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| 1      | Comparing changes nothing. Keen buyers sign 70% of the time, unsure 30%, and keen buyers got a comparison 75% of the time against 15%. | Dropped  |
| 2      | Comparing adds 15 points to the chance of signing. Keen buyers sign 60%, unsure 30%. 40% of past buyers got a comparison.             | Kept     |

In both, the other three steps change nothing: 50%, 35% and 30% of past buyers got them. `run` picks the random numbers, starting at 1, so a result can be repeated. The result carries every figure the screen shows. The deciding code never reads the sample's hidden rule.

**Pass marks,** checked in the unit test over runs 1 to 1,000 and not to be lowered:

- Sample 1 keeps anything in at most 50.
- Sample 1's past records favour the comparison in at least 900.
- Sample 2 keeps the comparison in at least 900.
- No other step is kept in more than 20, in either sample.

Two throwaway versions gave 26 and 21, 998 and 996, 956 and 956, and 0. Run 1 of each sample must give its expected result. If it does not, report it; do not search for a better-looking number.

**Say openly, in the decision record:**

- Sample 1's made-up buyers were changed once. In the first version past records favoured the comparison in only 633 of 1,000 runs, so the trap rarely appeared. The method did not change.
- The method misses small gains. A real gain of 10 points was kept in 46% of throwaway runs, and 5 points in 2%.
- It needs thousands of finished bookings. The demo has 148.

## W4, The What Works Page (#579)

**Start at:** `frontend/src/App.tsx`, `frontend/src/lib/persona.tsx` (`PERSONA_PAGES`), `frontend/src/pages/ImportPage.tsx` (Hero Card and choice cards), `docs/DESIGN.md`. Needs W3.

**Build:**

1.  Route `/what-works`, label **What Works**, in the sidebar's Plan group, open to every persona.
1.  A Hero Card, with one line: "Mortar tests which next steps get more SPAs signed." Reuse an existing hero image.
1.  Two choice cards: **Sample 1** and **Sample 2**, each reading "3,000 simulated bookings". Neither name nor text gives the answer away. Clicking a card runs it; there is no second button. The cards are the screen's main action, so nothing else is coral.
1.  One result card. Before a run it reads "Pick a sample. Mortar finds what works." During a run it ticks off three steps in about 3 seconds: **Study Past Bookings**, **Try It On New Bookings**, **Keep Or Drop**. With reduced motion the result shows at once.
1.  The result: a pill, **Kept** (`positive`) or **Dropped** (`neutral`); the step's name; two plain bars, **Asked To Compare** and **Carried On As Usual**, with the share signed and the counts; and one sentence. Dropped reads: "It looked good in past bookings. In a fair test it made no clear difference."
1.  After Kept: "Now first on N open bookings", linking to them, and **Undo**. N counts only bookings this viewer may open. After any run: **Run Again**, which uses the next run number.
1.  Under the result, one collapsed row, **How Mortar Learned This**, with `aria-expanded`:

    | Part               | Holds                                                                                          |
    | ------------------ | ---------------------------------------------------------------------------------------------- |
    | What Changed       | The first step before and after this run. After a drop, that Call The Buyer comes first          |
    | Why                | How past bookings with and without the step ended, as counts                                   |
    | How It Was Checked | How the new bookings were split, and how each group ended                                      |
    | Also Tried         | The other steps, and that none held up                                                         |
    | About This Sample  | What was hidden in it, shown only after a run, and "Simulated. Not a result from real buyers." |

    Every figure comes from the engine's result. No AI writes any of it.

**Where the result lives:** in this browser, under `mortar.whatWorks`, read and written inside try and catch, through one shared store that W5 reads. One visitor's run never changes another's screen. The last run wins. Undo clears it.

**Docs:** a What Works section in `docs/DESIGN.md` and `docs/USER-GUIDE.md`, the route table in `docs/agents/project.md`, one Guided Tour step in place of another, and a decision record for how Mortar learns.

## W5, A Kept Step Leads The Case (#580)

**Start at:** `frontend/src/components/case/nextStep.ts` (`nextStepFor`, `stepToTask`), `frontend/src/components/chase/chase.ts` (`taskTitle`), `docs/decisions/0020-rule-based-default-next-step.md`. Needs W2 and W4.

**Build:**

1.  While the comparison is kept, a booking that W2's rule covers leads with **Compare Nearby Projects** in place of **Call The Buyer**. The `NextAction` stays `call_buyer`, as Reschedule Missed SPA Signing already does for its action, so the database, the server and Mortar AI do not change.
1.  The step carries one quiet line, **Learned By Mortar**, linking to What Works.
1.  A task raised from it is titled "Compare Nearby Projects And Call" with the buyer's name. An open Call The Buyer task for the booking still counts as the same step, so no second one is created.
1.  Every screen agrees: Overview, All Actions, Bookings, Case, Sales Chart and the Manager's queue.
1.  Dropped or undone: every screen goes back to **Call The Buyer** at once.
1.  Rewrite decision record 0020 to include the learned step.

**Must not change:** a case passed to another desk stays with that desk.

**Known limit:** Ask Mortar AI, Slack and connected agents read the server, so they still say Call The Buyer. Say so in the decision record.

## W6, One Clear Button On The Case Page (#581)

**Start at:** `frontend/src/pages/BookingDetailPage.tsx`, `frontend/src/components/case-v2/NextStepCard.tsx`, `frontend/src/components/layout/AddMenu.tsx`. Lands after #574 and W2.

**Today:** BK-9004 shows nine actions at once: Review Reading, Pass To, Close Case, Add Update, Add Task, Use This Action, What To Do, Record An Update and Copy Message.

**The rule:** show what could change or block a decision, and fold the rest.

**Build:**

1.  One coral button: Review Reading while a reading waits, otherwise the next step's own action.
1.  Beside the next step: Add Task and What To Do. Use This Action shows only when Mortar AI suggests a different step, as today.
1.  Record An Update moves into the Add Update menu on a case. Today that menu only offers Paste A Message and uploads, so move the action before removing its button.
1.  Pass To, Close Case and Copy Message move into one **More** menu. Close Case keeps its danger colour and its dialog.
1.  Never folded: a reading to review, a stall reason, a bank still deciding, a missing paper.
1.  Point the Guided Tour steps for Record An Update and Copy Message at their new places.

**Must not change:** what any action does, and who may use it.

## S1, A Person Confirms Every Signing (#582)

**Start at:** `packages/core/src/documents/decide.ts`, `packages/core/src/documents/read.ts` (`SIGNED`). Lands after #574.

**Bug:** an agreement that says it has not been signed by the purchaser is read as signed and recorded by itself.

**Fix:**

1.  Every `spa_signed` read from a document is a proposal, with the reason "A person confirms every SPA signing."
1.  Text that says it is not signed is not read as a signed SPA, in English and Malay.
1.  A loan agreement kept until the SPA is signed is read again only after a person confirms the signing.
1.  Update decision record 0042, which leaves signing unchanged today.

**Tests:** the failing sentence; a clean signed SPA, now a proposal; Malay for both. Tests that expect a signed SPA to record itself now expect a proposal: `decide.test.ts`, `approvals.test.ts`, `auto-update.test.ts`, `any-order.test.ts`. None loses an assertion.

## S2, An Update Goes To The Bank It Names (#583)

**Start at:** `packages/core/src/jev.ts` (`proposalFromExtraction`). Lands after #574.

**Bug:** a loan update is proposed against the last bank still deciding, whatever bank the message names. On BK-9002, a message from Malayan Trust Bank is proposed against Crestline Bank.

**Fix:**

1.  Find the bank from a bank named in the message, then from the sender's name against the booking's bankers. If the two disagree, the bank is unclear.
1.  A clear bank is the only one the update may go to. When that bank has already decided, the update never moves to another bank.
1.  With one bank on the booking and none named, it goes to that bank, as today.
1.  When the bank is unclear and more than one could apply, Mortar proposes nothing. The message says "Mortar AI could not tell which bank this is about." and offers Record An Update.

**Must not change:** a document receipt still reaches the bank that approved the loan.

**Tests:** two banks still deciding, a message from each; a named bank that already decided; a name and sender that disagree; no bank named, with one bank and with two.

## S3, Kept Papers Have An End Date (#584)

**Start at:** `server/db/documents.ts` (`purgeUnlinkedDocuments`), `server/src/documents/waiting.ts`. Lands after #574.

**Gap:** a paper waiting for a missing step is skipped by the 72-hour clean-up, so if that step never comes it is kept with no end.

**Fix:** remove a waiting paper 90 days after upload, or 72 hours after its booking is cancelled or lapses, whichever is first. Check the limit before reading a kept paper again. Say the limit where the paper is shown as kept, and in `docs/architecture/security-privacy.md#data-retention`.

**Must not change:** a paper linked to a booking, and any record of a booking that became a transaction.

## Order

1.  #574 merges first. S1, S2, S3 and W6 touch the same files.
1.  In parallel: W1, W2 and W3. S1 and S2 start as soon as #574 lands.
1.  W4, then W5.
1.  W6, after W2.
1.  S3 can land at any time after #574.

## Done

1.  Every ticket's acceptance criteria are ticked and `bun run verify` is green.
1.  The walk works on the live site, at 1280 x 720 and 1440 x 900, in light and dark.
1.  Someone who has never used Mortar finishes the walk from a card that lists only the eight steps, without help. Record where they stopped or asked.
1.  They can then say in their own words what Mortar did in Sample 1 and in Sample 2.

Items 3 and 4 decide whether the pass is simple enough. A fail goes back to the screen that caused it, not into more explanation.

## Out Of Scope

- Real competitor data, maps and distance search.
- Learning from messages, or Mortar AI changing its own wording.
- A chatbot for buyers, and any message Mortar sends by itself.
- The Forecast card "Second Bank After A Rejection". It plans for a different change from the one this pass tests, and a replacement needs its own record under decision records 0016 and 0034.
- The paper checklist, bank packs, WhatsApp export and WhatsApp button. They are good candidates for the next pass.
