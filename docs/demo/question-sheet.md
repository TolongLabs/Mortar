# Question Sheet

One sentence per answer, then where to show it in the app. The questions come after the 20-minute pitch and run for 10 minutes. Answer in the first person plural, and name the basis when asked: evidence, our assumption, or what the prototype does. When the honest answer is "not yet", say "not yet" first, then what would make it true.

Every booking, buyer and figure in the app is synthetic. The demo clock is 18 September 2026 (`REFERENCE_DATE`). Show a figure only from the Manager profile, after the [Figures Bridge](/docs/demo/pitch-script.md#figures-bridge) has been rehearsed once.

Contents:

1.  [Sales](#sales)
1.  [Finance](#finance)
1.  [IT](#it)
1.  [The Pilot](#the-pilot)
1.  [Numbers To Know](#numbers-to-know)
1.  [Figures To Avoid](#figures-to-avoid)

## Sales

| Question                                                                            | One-sentence answer                                                                                                                                                                                                                   | Show                                            |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Staff still type every update in. Which job do they stop doing?                     | They stop building the chase list by hand and asking around who owns the next move: Today builds it from confirmed updates, though we have not yet measured the time saved.                                                           | Today, as `sales-nurul-aina`                    |
| What happens when the banker does not answer?                                       | After 9 working days with no decision, the case shows "Bank Has Not Decided" and puts Call The Banker on the Loan Admin's Today, with her name on it.                                                                                 | BK-9001, Waiting On and Next Step               |
| Do buyers, bankers or lawyers need to adopt anything?                               | No: the developer has no authority over them, so staff paste their messages in and confirm what they say.                                                                                                                             | BK-9001, Paste A Message                        |
| Can the AI approve a loan or move a case on its own?                                | No: Mortar AI's reading is a proposal that only a person's confirmation turns into a record, and below 0.60 confidence it is marked Needs Review.                                                                                     | BK-9001, the reading under the banker's message |
| What if the AI reads a message wrong?                                               | Staff dispute or dismiss the proposal and record the right update by hand, and the case's History keeps who confirmed what.                                                                                                           | BK-9001, History                                |
| Do you block a booking for financing risk?                                          | No: bookings are taken as today, and the risk flag only advises follow-up, because the bank makes the credit decision.                                                                                                                | Case, Financing Risk                            |
| Can one salesperson see another's buyers?                                           | Every unit's state is visible to the team, but a buyer and a case open only on the desk that holds the booking.                                                                                                                       | Sales Chart, then a unit on another desk        |
| What happens the day a bank rejects, a buyer hesitates or an appointment is missed? | Each reaches a desk the same day: a rejection with no bank left puts Financing Review on Loan Admin's Today, a buyer concern puts Call The Buyer on Sales Admin's, and a missed appointment is first on Legal's the next working day. | Today, per profile                              |
| What does Create Task do?                                                           | It puts a task with an owner and a due date on that person's queue, and it never messages the buyer or the bank.                                                                                                                      | Case, Next Step, Add Task                       |
| Is the 3D building just decoration?                                                 | It is the same data as the grid beside it: every unit's state, and a click that opens the case.                                                                                                                                       | Sales Chart, Grid                               |
| Why are some floors 3A, 13A and 23A?                                                | Many Malaysian developers skip the number four, and the project settings choose skip-four or plain numbering.                                                                                                                         | Settings, project layout                        |
| Where does Available come from?                                                     | In the prototype from the project layout in Settings, and in a pilot from the unit register imported beside the bookings; without a register a unit shows as unknown, never as available.                                             | Sales Chart                                     |
| Does the Booking Owner picker show which agency's buyers sign?                      | No: it highlights units by recorded owner and is not an agency conversion table.                                                                                                                                                      | Sales Chart, Booking Owner                      |
| Are the What To Do playbooks your bank and legal policy?                            | No: each reads Illustrative, Not Yet Reviewed until a named Loan or Legal reviewer validates it against the panel's real policy.                                                                                                      | Case, What To Do                                |

## Finance

| Question                                                       | One-sentence answer                                                                                                                                                                             | Show                                           |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Can Treasury use the expected-to-sign value for cash planning? | No: it weights full booking prices by the chance of a signed SPA, and cash needs payment amounts and dates that Mortar does not hold.                                                           | Forecast, as `manager`                         |
| Is the forecast AI?                                            | No, arithmetic: for each live booking we take the share of similar past cases, at the same stage and age, that signed within 30 days, and add them up, with every rate showing its sample size. | Forecast, How This Is Counted                  |
| How often was the forecast right?                              | Run at 19 August on what was recorded by then, it expected 9.9 signings by booking day 30 and 10 happened, on simulated history, not on the group's data.                                       | Forecast, Signing Outlook, How This Is Counted |
| Where is the one number?                                       | The 30-day verified SPA rate: for 23 July to 19 August, 11 of 25 bookings signed by booking day 30 (44%), with cancellations and lapses kept in the count.                                      | Forecast, Cohort Result                        |
| Where does "eight extra SPAs" come from?                       | Arithmetic on assumptions: 40 stalled bookings times a 20-point lift, a planning input the pilot replaces, not a result.                                                                        | Forecast, the scenario                         |
| What is Release Review?                                        | A list for a person's decision, never an action: a withdrawn buyer, two rejections with no bank left, or a month with no live application; Mortar never cancels a booking.                      | Team, Release Review                           |
| Does Stalled Booking Value mean that person lost the money?    | No: it is the full booking price of stalled bookings whose next move sits with that person, not a loss estimate.                                                                                | Team                                           |
| Who confirmed that update, and when did it happen?             | History shows Occurred On and Recorded On, who reported it and who confirmed it, so a month-end cut-off is checkable.                                                                           | Case, History                                  |
| Why 30 days?                                                   | A horizon short enough to enrol and read a cohort within one quarter; it measures a contract secured, not cash received.                                                                        | Forecast, Cohort Result                        |
| What does this problem cost the group?                         | Not yet known: no public figure gives the group's own leakage rate, and pilot weeks 1 and 2 rebuild it from closed files.                                                                       | None                                           |

## IT

| Question                                                         | One-sentence answer                                                                                                                                                                                   | Show                                      |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Why add this when the group already has an ERP rolling out?      | Mortar is not a system of record: it holds the follow-up between desks, who owes the next move and what evidence closed it, and feeds whichever system keeps the master booking.                      | Today, then a case's History              |
| Which record wins when the booking register and Mortar disagree? | Not yet automatic: the register wins for the booking and the unit, but a re-imported sheet does not update existing bookings, so a pilot reconciles by hand each week.                                | Add Bookings                              |
| Any visitor can pick Manager. How does real sign-in work?        | Not yet real: the picker is a demo convenience, and the server already enforces each profile's access through a signed session, which single sign-on would replace.                                   | Sign In, then a hidden booking's 404      |
| Can real buyer messages go in on Monday?                         | Not yet: real data needs agreed identity, processing and retention terms, and Ask Mortar AI runs on a free tier we restrict to simulated data.                                                        | Settings, System Status                   |
| Does the pilot need a new AI vendor?                             | No: message reading runs on a cloud API or a self-hosted model by one setting, and Ask Mortar AI and document reading run on any OpenAI-compatible endpoint the group already uses.                   | Settings, System Status                   |
| What runs Mortar AI?                                             | Two engines behind one name: TypeSafe's Jev reads messages into typed choices with a probability, and a language model answers questions only from the asker's bookings through five read-only tools. | Ask Mortar AI                             |
| What if the AI is down?                                          | Reading falls back to a cached answer or none, Ask Mortar AI answers from counts of the same bookings, and no page waits on either.                                                                   | Ask Mortar AI, Counted From Your Bookings |
| Can an agent read Mortar?                                        | Not yet: #264 adds a read-only, token-gated agent endpoint that reads Mortar with one profile's access.                                                                                               | None                                      |
| Where is buyer data kept, and for how long?                      | In one Postgres database; a booking that became a transaction is kept for 7 years, and Delete Demo Data never touches a visitor's own booking.                                                        | Settings, Demo Data                       |
| What does it cost to run?                                        | Not yet costed for production: today it runs on one free Render service and a free database, which proves the mechanism, not the cost.                                                                | None                                      |

## The Pilot

| Question                                                             | One-sentence answer                                                                                                                                                                                           | Show                    |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| How does the pilot prove extra signings and not just faster ones?    | Not with the 30-day rate alone, since faster signings also raise it, so we propose following both groups to booking day 90 and comparing the share that ever signs.                                           | Forecast, Cohort Result |
| What does the pilot look like?                                       | Twelve weeks on one project with one Sales Admin: two weeks of baseline from closed files, two of the assisted queue, four of a live cohort beside ordinary follow-up, and four to audit signings with Legal. | None                    |
| When would you stop funding it?                                      | Our proposed rule: stop if, at week 12, the assisted cohort's 30-day verified SPA rate is no higher than the comparison group's, or if the admin has stopped working from Today by week 4.                    | None                    |
| What is hard about the pilot?                                        | The comparison, not the software: enrolling a cohort, keeping a comparable group on ordinary follow-up, and agreeing who is eligible before we start.                                                         | None                    |
| What do you need from us?                                            | One named coordinator, one mature project cohort, and Legal's access to signing evidence.                                                                                                                     | The close slide         |
| Does seven of eight mean the group loses most bookings to financing? | No: eight self-selected practitioners in mixed roles rank what to investigate first, not the group's cause share.                                                                                             | None                    |

## Numbers To Know

Every figure the team may quote. Public figures name their source; surveyed figures carry their sample of eight; simulated figures come from the demo data and move as the demo runs.

| Figure                                              | Kind       | Source                                                              |
| --------------------------------------------------- | ---------- | ------------------------------------------------------------------- |
| RM2.2 billion unbilled sales at 30 June 2026        | Public     | The sponsor's 2Q 2026 results, 27 August 2026                       |
| 38% average loan rejection, RM500k to 700k homes    | Public     | REHDA Property Industry Survey, 2H2025, March 2026                  |
| Six to twelve weeks a booking can hold a unit       | Brief      | The challenge brief, as a range                                     |
| 7 of 8 name loan rejection the biggest cause        | Surveyed   | Practitioner survey, n = 8, mixed roles                             |
| 5 of 8 say bookings stall at credit assessment      | Surveyed   | Practitioner survey, n = 8                                          |
| 148 bookings, 936 units, three blocks               | Simulated  | Demo data, Aster Heights                                            |
| 11 of 25 signed by booking day 30 (44%)             | Simulated  | Forecast, Cohort Result, 23 July to 19 August                       |
| 20.8 expected signings by booking day 30, 17 to 25  | Simulated  | Forecast; the 50 live bookings' chances added up                    |
| 9.9 expected and 10 signed in the accuracy check    | Simulated  | Forecast, How This Is Counted, run at 19 August                     |
| 9 working days before a bank counts as undecided    | Public     | Association of Banks in Malaysia, October 2017: 2 to 9 working days |
| 0.60 confidence, below which a reading needs review | Prototype  | `JEV_REVIEW_THRESHOLD` in `packages/core/src/jev.ts`                |
| 20% to 40% lift for stalled bookings                | Assumption | A planning input the pilot replaces                                 |

## Figures To Avoid

- "60 percent of loans rejected": a misread of Bank Negara Malaysia's approval-by-value ratio.
- The group's RM5.41 billion order pipeline: it is not property bookings.
- Any cash figure from the 40 times 20% arithmetic, and any claim of recovered revenue or a measured lift.
