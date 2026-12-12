# Mortar Pitch Script

The finals pitch on 15 December 2026: 20 minutes of presentation and live demo, then 10 minutes of questions. Most of the slot is the live app.

- **Deck:** [mortar-pitch-deck.html](mortar-pitch-deck.html), ten slides plus backup slides after the close. The [PDF](mortar-pitch-deck.pdf) is the backup.
- **Live App:** [mortar-d18f.onrender.com](https://mortar-d18f.onrender.com), on simulated data only. The demo clock is 18 September 2026.
- **Driver's Inputs:** the [Input Card](input-card.md), word for word.
- **Questions:** the [Question Sheet](question-sheet.md).

Every spoken line below is written in full. The word count beside each slide is at 130 words a minute; the times are where each slide starts and ends.

Contents:

1.  [Run Of Show](#run-of-show)
1.  [Roles](#roles)
1.  [Before The Slot](#before-the-slot)
1.  [Talk Track](#talk-track)
1.  [Fallbacks](#fallbacks)
1.  [Word Budget](#word-budget)
1.  [Evidence And Assumptions](#evidence-and-assumptions)
1.  [Know The Company](#know-the-company)
1.  [Do Not Say](#do-not-say)

## Run Of Show

| Time          | Part                                                                        | Slides and beats                                                                               | Words |
| ------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----- |
| 00:00 – 01:00 | Who we are, and a question for the room                                     | 1 Team, 2 The Problem                                                                          | 130   |
| 01:00 – 13:00 | Live: the finals path                                                       | 3 Who It Is For, 4 How It Works, 5 Demo Cue, beats 1 to 6, 6 Today Versus Mortar, 7 The Number | 1,300 |
| 13:00 – 15:00 | Limits: where AI helps, where it is premature, prototype against production | 8 AI Limits And The Production Path                                                            | 260   |
| 15:00 – 18:00 | The 12-week pilot and the ask                                               | 9 The Pilot, 10 The Ask                                                                        | 390   |
| 18:00 – 20:00 | Spare                                                                       | Questions first; beat 6 only if time is left                                                   | 0     |

## Roles

| Role      | Does                                                                                     | Name |
| --------- | ---------------------------------------------------------------------------------------- | ---- |
| Presenter | Speaks every line, faces the room, never touches the laptop                              |      |
| Driver    | Works the laptop in silence, follows the clicks in order, never narrates                 |      |
| Timer     | Holds the clock and the fallbacks; shows the presenter the time at 6:00, 13:00 and 17:00 |      |

Nobody narrates a click. When the presenter says "Watch the case", the driver has already clicked.

Before rehearsing, each pitcher runs the Guided Tour once per profile: the Take A Guided Tour button, bottom right of every screen, then Start Tour. It is not on stage.

This repository is public, so names stay off the deck and this table. Write them into the room copy of the deck and the script, outside the repository.

## Before The Slot

The 10 minutes before the slot, in order. The full day-before and hour-before steps are in the rehearsal runbook (#269).

1.  The driver opens the deck full screen on slide 1, and the live app in a second window at 1440 x 900.
1.  In the app, sign in as each of `sales-nurul-aina`, `legal-admin` and `manager` once, so each loads warm.
1.  As Manager, open `/sales-chart` and walk into unit A-23A-02 once; the first walk-in pauses for about two seconds, so it must not be the one on stage.
1.  Check the preconditions: BK-9001's payslip request from Apex Bank is still waiting for review, and BK-9006 has no SPA appointment. If either has moved, reset: as Manager, Settings, Delete Demo Data, then Add Demo Data.
1.  Open the [Input Card](input-card.md) on the driver's phone or on paper. Copy the buyer's reply to the clipboard.
1.  Beat 1 opens BK-9001 by searching `A-12-03`: it is not the top row of Nurul's queue, because its next move is Loan Admin's.
1.  Close every notification. Put the PDF of the deck on the desktop as the backup.
1.  If beat 6 runs, set up the agent client in an empty folder. The token is `MORTAR_MCP_TOKEN` in the owner's secrets file; never paste it anywhere. Save `mortar-mcp.json` with the `${...}` left literal:

    ```json
    {
      "mcpServers": {
        "mortar": {
          "type": "http",
          "url": "https://mortar-d18f.onrender.com/api/mcp",
          "headers": { "Authorization": "Bearer ${MORTAR_MCP_TOKEN}" }
        }
      }
    }
    ```

    Then load the secrets into the shell and start the client limited to Mortar's tools:

    ```sh
    set -a; . ~/.config/tolong/secrets.env; set +a
    claude --setting-sources project --mcp-config mortar-mcp.json --strict-mcp-config --allowedTools mcp__mortar --disallowedTools "Bash Read Grep Glob WebFetch WebSearch Write Edit" --model haiku
    ```

    The flags keep the client to Mortar's tools; without them it can read the laptop's own notes into the answer. The demo data is as of 18 September 2026, so the client may remark that day counts do not match today's date.

## Talk Track

### 1. Team: 00:00 – 00:35, 62 Words

**Presenter:** "Good afternoon. We are Team NexTechnologies, and this is Mortar. Before we start, a show of hands. Who in this room could say, today, how many of this month's bookings will reach a signed SPA? Keep your hand up if you could say who is chasing each one. That gap, between a booking and a signed SPA, is what we built for."

**Why it works:** the room commits to an answer before we make a claim.

**Check before rehearsal:** the four names and roles on the slide.

### 2. The Problem: 00:35 – 01:00, 54 Words

**Presenter:** "A booking is a promise. Only a signed SPA is a sale. In between, three desks pass one file around: Sales, Loan Admin and Legal. For homes of five to seven hundred thousand ringgit, banks reject thirty-eight percent of loans. And today, nobody owns the gap between a bank's answer and the next move."

**Why it works:** one public number, and the gap in one line.

**Check before rehearsal:** the 38% footer reads REHDA, 2H2025, public.

### 3. Who It Is For: 01:00 – 01:25, 51 Words

**Presenter:** "Mortar is for the people who chase. A sales admin who starts each morning not knowing which buyer to call. A loan admin waiting on banks. A legal admin booking signings. And a manager who has to tell finance how many bookings will sign. Each opens Mortar to one list: theirs."

**Why it works:** four people the judges have met, not a feature list.

**Check before rehearsal:** the slide names the same four desks the demo opens.

### 4. How It Works: 01:25 – 02:00, 70 Words

**Presenter:** "Three steps. One: a message comes in from a banker, a buyer or a lawyer, and staff paste it into the case. Two: Mortar AI reads it and proposes what changed, and a person confirms it before anything moves. Three: the case names who acts next, and the manager's forecast counts only confirmed updates. AI proposes. People confirm. Every next move has a name on it. Let us show you."

**Why it works:** the rule the demo proves, said once before the demo.

### 5. Demo Cue: 02:00 – 02:15, 25 Words

**Driver:** switch to the app window, already on `/chase` as `sales-nurul-aina`.

**Presenter:** "Watch for three things: one list per person, an AI that only proposes, and one number for the manager. Everything you see is simulated data."

**Why it works:** the judges get a checklist to tick off while we demo.

**Check before rehearsal:** the QR code opens the live site.

### Beat 1. Her Morning: 02:15 – 03:30, 88 Words

**Driver:** on `/chase` as `sales-nurul-aina`, the Overview with My Queue. Pause two seconds on the queue. Click Search in the sidebar (or press `/`), type `A-12-03`, choose BK-9001.

**Presenter:** "This is Nurul's morning. Not the whole project. Her queue. Each row is a booking that needs a move from her today, with the reason. Nurul does not hunt through spreadsheets and chat groups to find out who to chase. She also coordinates every booking she sold, so she can open any of them."

**Presenter, as the case opens:** "Raymond Tan, unit A-12-03. Booked sixteen days ago. He applied to Apex Bank, and Apex has not decided after ten working days. The case says what it is waiting on, and who moves next."

**Why it works:** the first screen answers "who do I chase, and why".

### Beat 2. A Message Becomes An Update: 03:30 – 06:30, 214 Words

**Driver:** on BK-9001. Click Review Reading. Stop, and look at the presenter.

**Presenter:** "Yesterday the banker sent this. Read it with me: 'Still need latest three months slip gaji ah, current one only got June.' That is how bankers write. Mortar AI read it and proposes an update: documents requested, a payslip, for Apex Bank. Note the bank. If a buyer has applied to two banks, the proposal names which one, and a person checks it. Nothing has changed yet. Mortar AI cannot change a case. A person has to confirm."

**Presenter, to a judge:** "Would you tell us when to confirm it?"

**Driver:** when the judge says so, click Confirm.

**Presenter:** "Confirmed. Now the case waits on the buyer's payslip, not on the bank. That changes who chases. Then the buyer replies on WhatsApp, in Malay."

**Driver:** Add Update, then Paste A Message. Sender Role Buyer, the reply from the Input Card, leave the date and time as filled in. Add Message. Wait for the proposal, then Review Reading.

**Presenter:** "'Slip gaji tiga bulan dah saya hantar.' The payslips are sent. Mortar AI proposes: documents received, payslip, Apex Bank. One more check by a person."

**Driver:** Confirm.

**Presenter:** "The payslip request clears for Apex Bank, and the bank's decision clock starts again. Two messages, two proposals, two confirmations by a person. No retyping into a status sheet. The history keeps when it happened, when it was recorded, and who confirmed it. And the bank still decides the loan. We do not claim otherwise."

**Driver:** on the next-step card, Copy Message. Choose Bahasa Malaysia, then Copy.

**Presenter:** "Mortar also drafts the next message, in English or Malay. Nurul copies it into her own chat. Mortar never sends a message itself."

**Why it works:** the judge's "now" proves a person is in charge, not the AI.

**Check before rehearsal:** the reply proposes Documents Received for Apex Bank. If it does not, the Fallbacks section says what to do.

### Beat 3. Three Desks, One Record: 06:30 – 08:15, 147 Words

**Driver:** switch profile to `legal-admin`. Open `/legal`. Pause on the list of approved loans with no SPA appointment. Open BK-9006.

**Presenter:** "Now the legal desk. Same project, same record, a different list: loans that are approved but have no SPA appointment yet. Each one is a sale that is nearly done and can still slip. This is Chen Jia Hao, unit A-23A-02. His loan from Malayan Trust Bank is approved."

**Driver:** click Review Reading.

**Presenter:** "The solicitor wrote to Nurul, on the sales desk, last night: the SPA signing is set for Friday the twenty-fifth at two-thirty. In most companies that message stays in one person's phone. Here it is on the case, and Mortar AI read the date."

**Driver:** Confirm. The date reads 25 September 2026.

**Presenter:** "Legal confirms. The case now shows the appointment, and it leaves the no-appointment list. It is not signed: an appointment is not a signing. If Friday passes unsigned, the case comes back to the top of Legal's list the next working day. Sales, Loan and Legal never had to send each other a spreadsheet."

**Why it works:** the same record crosses three desks with no handover.

### Beat 4. A Held Unit Is Real Stock: 08:15 – 09:15, 64 Words

**Driver:** switch profile to `manager`. Open `/sales-chart`. Click unit A-23A-02 and walk in. Hold for 20 seconds.

**Presenter:** "Now the manager's view. This is the project as stock. Every unit, coloured by how far its booking has got. Here is Chen Jia Hao's unit, A-23A-02. It is held by a booking, and until the SPA is signed, it is stock that is off the market. When a booking stalls, this is what it costs: a real unit that nobody else can buy."

**Driver:** step back out to the building.

**Why it works:** stalled bookings become a unit you can see, not a row.

**Check before rehearsal:** walk into A-23A-02 once before the slot.

### Beat 5. The Number: 09:15 – 10:45, 151 Words

**Driver:** open `/forecast`. Stop on the first number, then scroll to What To Change.

**Presenter:** "And the question we asked you at the start. How many will sign? This is the manager's answer. Of the bookings made from 23 July to 19 August, eleven of twenty-five signed by day thirty: forty-four percent, with exits kept in the count. Beside it, booked value against the value expected to sign: about twenty-one SPAs, likely seventeen to twenty-five. It is arithmetic, not AI: for each live booking, the share of similar past bookings that signed within thirty days, added up. Below it, one change to test: after a bank rejects, get the buyer to a second bank. Here are the bookings eligible now, and who owns each. If that rate lifts twenty points, that is four more SPAs for every twenty eligible bookings. The lift is a planning assumption the pilot measures. We do not call it cash."

**Driver:** Copy Weekly Summary.

**Presenter:** "Each week the manager copies this summary into the team's channel."

**Why it works:** it closes the loop on the opening question with a number and its derivation.

**Check before rehearsal:** read the figures on screen against the [Figures Bridge](#figures-bridge).

### Beat 6. An Agent Reads Mortar: Spare Time Only

Run this beat only when the agent endpoint (#264) is on the live site and passed the last full rehearsal. Otherwise drop it whole and say nothing about it.

**Driver:** switch to the agent client (set up in [Before The Slot](#before-the-slot)). Ask: "Which bookings are stalled over 10 days?" The answer lists 8 bookings, BK-0024 (57 days) and BK-0113 (54 days) first, from one Mortar tool call.

**Presenter:** "One more door. An agent can read Mortar too, with the same limits as the person it acts for. The demo's clock stands at 18 September 2026, so we ask as of that date. It can read. It cannot change a record."

**Why it works:** agents get the same access rules as people.

**Check before rehearsal:** the answer comes from one Mortar tool call in about 10 seconds. The endpoint allows 8 tool calls a minute, so one rehearsal and the live run fit in the same minute.

### 6. Today Versus Mortar: 10:45 – 11:45, 95 Words

**Driver:** switch back to the deck, slide 6.

**Presenter:** "What changed? Today, the booking lives in a spreadsheet, the messages live in WhatsApp, and the signing evidence lives with Legal. Each desk keeps its own copy. With Mortar, there is one record per booking. The messages are pasted in and become confirmed updates. Each desk has its own list. And the manager's number counts only what a person confirmed. We do not replace the ERP. We hold the follow-up between desks, and the booking register stays the master record. Staff stop building chase lists by hand and asking around who owns the next move."

**Why it works:** it names the tools the judges' staff use today.

### 7. The Number Slide: 11:45 – 13:00, 128 Words

**Presenter:** "One measure judges all of this: the thirty-day verified SPA rate. Of the bookings made in a period, how many signed an SPA within thirty days, with cancellations kept in the count, and every signing checked by Legal. In our simulated data, eleven of twenty-five bookings signed by day thirty: forty-four percent. The change we propose to test is narrow. After a bank rejects, get the buyer to a second bank, fast. If that lifts the second-bank signing rate by twenty points, that is four more signed SPAs for every twenty eligible bookings. That lift is an assumption, and the pilot measures it. We chose thirty days so a cohort can be booked and read inside one quarter. It measures a contract secured. It does not measure cash."

**Why it works:** the problem statement asks for one change with a number and its derivation; this is that slide.

**Check before rehearsal:** every number on the slide carries its source and the word simulated.

### 8. AI Limits And The Production Path: 13:00 – 15:00, 245 Words

**Presenter:** "Where does AI help, and where is it premature? It helps in one narrow job: reading a message into a proposal. It picks from a fixed list: what happened, which document, which bank. It shows how sure it is. Below sixty percent, the proposal is marked for a person to review. It cannot invent a status, and it cannot confirm one. If it is down, staff record the update by hand, and no page waits for it.

"It is premature in the forecast. We could train a model to predict signings, but we have no real history to check it against, and a manager cannot audit a model's guess. So the forecast is arithmetic a finance controller can check by hand.

"And it is premature for real buyer data on Monday. This is a prototype. The data is simulated. The sign-in is a demo picker, though the server already enforces each person's access. Before real data goes in, the company needs single sign-on, agreed processing and retention terms, and an AI provider that IT approves. Mortar's reading can run on a cloud provider or on a model the company hosts itself, by changing one setting. Real data would not need a new vendor.

"What we have not built: more than one project at a time, an audit log screen for managers, a Malay interface, and re-importing a sheet as an update. Each is a line on this slide, because the pilot does not need them."

**Why it works:** the problem statement asks where AI is premature; we answer before a judge does.

**Check before rehearsal:** the provider claim is true on `main`; the agent line appears only if beat 6 runs.

### 9. The Pilot: 15:00 – 17:00, 222 Words

**Presenter:** "So here is what we propose: twelve weeks, one project, one sales admin.

"Weeks one and two: we take a mature intake of bookings and reconcile it against the SPAs that were actually signed, with Loan and Legal. We bring back the ranked causes of delay, the disputed files, and one change to test.

"Weeks three and four: one admin runs her day from Mortar's list. Bookings keep their usual process. Nothing gates a booking, and the buyer still chooses whether to try another bank.

"Weeks five to eight: eligible bookings are allocated in advance, within each booking week, either to the assisted follow-up or to ordinary follow-up. That allocation is fixed before anyone sees the outcome.

"Weeks nine to twelve: we compare the thirty-day verified SPA rate of the two groups, by their first allocation, with withdrawals and lapses kept in. To tell extra signings from faster ones, we also compare day-sixty conversion among bookings of the same age.

"Before we enrol anyone, we agree two things with you: the smallest gain worth having, and the staff time it may cost. If the result is too small or too uncertain, we say so, and we do not roll out. We also track booking volume and staff minutes beside conversion, so that nobody pays for a faster signing with a slower launch."

**Why it works:** it answers "how do you prove it" and "when would you stop" before they are asked.

**Check before rehearsal:** the slide shows the four phases and the two groups.

### 10. The Ask: 17:00 – 18:00, 95 Words

**Presenter:** "So, our ask is three things. One named coordinator, to own the pilot on your side. One mature project cohort, so the comparison starts from real bookings. And Legal's access to signing evidence, so every signing we count is one Legal confirms.

"We started with a question: how many of this month's bookings will sign, and who is chasing each one? Mortar answers both, from one record, with a person confirming every change. The pilot measures whether that produces more signed SPAs. Thank you. The live site and this deck are on the QR codes."

**Why it works:** the close repeats the opening question and ends on the ask.

**Check before rehearsal:** both QR codes open, and the timer shows 18:00 or less.

## Fallbacks

The presenter keeps talking; the driver acts; the timer watches the clock.

| When                                                      | Driver                                                                                    | Presenter says                                                                                |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| The site is slow to load                                  | Wait 10 seconds, then reload once; if still slow, switch to the deck's backup screenshots | "The demo server sleeps when idle; while it wakes, here is the same screen."                  |
| The pasted reply gets no proposal (Mortar AI unavailable) | Record An Update: Documents Received, Payslip, Apex Bank                                  | "When the AI is down, staff record the update by hand. That path is always open."             |
| The proposal is wrong                                     | Dismiss it, then Record An Update with the right values                                   | "A person decides. When the AI is wrong, we dismiss it and record what happened."             |
| The 3D walk-in is blank or stalls                         | Click Grid                                                                                | "Same units, same states, as a grid."                                                         |
| Ask Mortar AI answers "Counted From Your Bookings"        | Leave it on screen                                                                        | "The AI is busy, so Mortar answered from counts of the same bookings. It never makes one up." |
| The agent client fails                                    | Close it and return to the deck                                                           | Nothing about beat 6. Go to slide 6.                                                          |
| A beat has already been done (shared data changed)        | Skip that beat's clicks                                                                   | Say the beat's lines over the backup screenshot.                                              |

Do not debug in front of the room.

## Word Budget

| Part          | Slides and beats            | Budget | Written |
| ------------- | --------------------------- | ------ | ------- |
| Who we are    | 1, 2                        | 130    | 116     |
| Live          | 3, 4, 5, beats 1 to 5, 6, 7 | 1,300  | 1,033   |
| Limits        | 8                           | 260    | 245     |
| Pilot and ask | 9, 10                       | 390    | 317     |
| **Total**     |                             | 2,080  | 1,711   |

Beat 6 is outside the budget. Spare time goes to questions first, and to beat 6 only if time is left. The word counts above are ceilings, not targets: the test is a timed read with the clicks at 18 minutes or less.

## Evidence And Assumptions

| Claim                                          | Kind       | Source                                                                    |
| ---------------------------------------------- | ---------- | ------------------------------------------------------------------------- |
| RM2.2 billion unbilled sales, 30 June 2026     | Public     | CHGP 2Q 2026 results, 27 August 2026                                      |
| Six to twelve weeks a booking can hold a unit  | Brief      | Chin Hin challenge brief, bracketed as a range                            |
| 38% loan rejections, RM500k–700k homes, 2H2025 | Public     | REHDA Property Industry Survey, March 2026                                |
| 7 of 8 name loan rejection the biggest cause   | Survey     | Practitioner survey, n = 8, mixed roles                                   |
| 5 of 8 say bookings stall at credit assessment | Survey     | Practitioner survey, n = 8                                                |
| 20.8 expected SPAs by booking day 30, 17–25    | Prototype  | Simulated; 50 bookings' chances added up; moves as the demo runs          |
| Aster Heights: 936 units, 148 bookings         | Prototype  | Simulated layout; real inventory comes from the developer's unit register |
| 11 of 25 signed by day 30 (44%), 23 Jul–19 Aug | Prototype  | Simulated; Forecast's 30-Day SPA Rate, exits kept in the count            |
| Follow-up lifts stalled bookings 20% to 40%    | Assumption | Planning input the pilot replaces                                         |
| Chin Hin's leaks follow the survey's order     | Assumption | Rebuilt from closed files in pilot weeks 1–2                              |

**Figures To Avoid:** "60 percent of loans rejected" (a misread of BNM's approval-by-value ratio), the RM5.41 billion group order pipeline (not property bookings), and any cash figure derived from the 40 × 20% arithmetic.

### Figures Bridge

Rehearse this once, under the Manager profile and the desks' today (18 September 2026), before quoting any figure. To a finance controller, 148, 123, 64, 59, 50 and 21 on different screens look like populations that do not tie; this sentence ties them:

> "Of 148 recorded bookings, 25 exited, so 123 stand: 64 signed and 59 open. Of the 59 open, 50 are inside the day-30 estimate and 9 are older. Their 50 chances add up to 20.8 expected signings."

- **148 Recorded Bookings:** every booking in the demo, 140 generated and eight hand-written stories.
- **25 Exited:** recorded cancellations and lapses; Forecast's **Lost Bookings** lists them. Open it once before any conversion figure.
- **123 Units Booked:** the Sales Chart's first figure, the bookings still standing. It is not total intake.
- **64 SPA Signed:** confirmed signings among the 123.
- **59 Open:** unsigned and not exited; 50 are under 30 days from booking, 9 are older and stay in the queues.
- **20.8 Expected Signings:** the sum of the 50 bookings' day-30 chances, not a new count. Say "about 21", and never "21 bookings will sign".

No calculation changes between screens; only the population named does.

## Know The Company

- **Two Listed Entities:** Chin Hin Group Berhad is the wider group; Chin Hin Group Property Berhad (CHGP) is the property developer. Never mix their figures.
- **Property Leadership:** Chang Tze Yoong has been Group CEO of the property division since 1 January 2025, and an executive director since 3 July 2026.
- **Scale:** RM976.7 million FY2025 revenue; RM2.2 billion unbilled sales at 30 June 2026 across Dawn, Avantro, Crown, Aricia, Ayanna and Botanica Hills.
- **Systems:** the group signed with Kingdee on 13 August 2025 to put every business on one ERP backbone for finance, procurement and supply chain; the "One Chin Hin" update followed on 29 July 2026. Its booking interface is not public.
- **Buyers:** CHGP's own first-homebuyer guide tells buyers to compare banks, prepare documents and check eligibility before signing, the steps Mortar tracks.

Sources: [CHGP Annual Report 2025](https://cms.chinhinproperty.com/uploads/WEBSITE_Chin_Hin_Group_Property_Berhad_AR_2025_8757f6df1c.pdf), [CHGP 2Q 2026 results](https://thesun.my/business/chgp-q2-revenue-rises-27-on-stronger-property-development/), [Chang Tze Yoong appointment](https://www.marketscreener.com/quote/stock/CHIN-HIN-GROUP-PROPERTY-20701122/news/Chin-Hin-Group-Property-Berhad-Announces-Appointment-of-Chang-Tze-Yoong-as-Group-Chief-Executive-Off-48674579/), [Kingdee agreement](https://www.thestar.com.my/business/business-news/2025/08/20/chin-hin-in-kingdee-tie-up-for-digital-transformation), [One Chin Hin](https://www.chinhingroup.com/news/shaping-the-next-chapter-the-one-chin-hin-transformation/), [First-homebuyer guide](https://chinhinproperty.com/first-homebuyer-guide/).

## Do Not Say

- That receiving a document approves a loan or recovers a sale. It clears one document blocker; the bank still decides.
- That completing a task verifies a milestone. A milestone needs its own confirmed event.
- That we increased conversion, saved inventory days or brought cash forward. The pilot produces those numbers.
- That IFCA is Chin Hin's system. One survey respondent suggested it; Kingdee is the announced ERP programme.
- That Mortar sends WhatsApp messages. Staff paste messages in; Mortar never sends anything.
- That the forecast is AI. It is arithmetic on stage rates, with a range.
- That a signed SPA means cash received, revenue earned or commission payable. Say "SPA execution is the conversion milestone we measure".
- That Available means unsold in Chin Hin's own system. It comes from the prototype's layout; a pilot imports the unit register.
- That Release Review cancels anything, or that two rejections mean release. A person decides; banks apply their own credit policies.
- That a Release Review or Stalled Booking Value figure is a loss, cash or stock days saved. Every money figure there is full booking prices.
- That the named follow-up owner caused the delay. They own the chase.
- That the seven Loan Approved, No SPA Appointment bookings only need a signing date. They have recorded approval and no appointment; Legal checks what still blocks signing.
- That Mortar makes sure every booking has a named person until it signs. It shows who should act next and lets staff assign dated work; the pilot tests whether that produces more timely SPAs.
- That nobody retypes anything, or that one click confirms an update. Staff paste the message and check Mortar AI's proposal, bank included, before confirming.
- That Mortar sees a booking before the sheet's required fields exist, or that it gates a booking on financing risk.
- That the Booking Owner picker ranks agencies or salespeople by conversion.
- That the evidence has a name on it as proof of execution. It is a staff-confirmed record; Legal's execution audit is separate.
- That every unsigned day costs a set amount in late-delivery damages.
- That Mortar AI and Ask Mortar AI are two separate AIs. Mortar AI reads and answers; Ask Mortar AI is the panel where staff ask.
