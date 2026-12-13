# Mortar Pitch Script

The finals pitch on 15 December 2026: 20 minutes of presentation and live demo, then 10 minutes of questions. Most of the slot is the live app. The slides follow the order of the team's Kotak finals deck: team, problem, users, how it works, live demo, innovation, architecture, impact, the pilot and the close, with two Mortar AI slides after the architecture.

- **Deck:** [mortar-pitch-deck.html](mortar-pitch-deck.html), twelve slides, then five backup slides (B1 to B5) after the close. Press `N` to put the slide and its notes side by side, `R` to go back to slide 1, `End` for the backups. The notes are this script's [Talk Track](#talk-track) and [Backup Slides](#backup-slides): served over HTTP the deck reads this file, and opened as a file it reads a copy that `bun run deck:notes` refreshes. The [PDF](mortar-pitch-deck.pdf) is the backup, and the [PowerPoint](mortar-pitch-deck.pptx) carries the notes. The **Edit** button in the notes changes that slide's section here: in Chrome or Edge it saves this file and the deck's copy after you pick the `docs/demo/final` folder once; other browsers download the new file.
- **Live App:** [mortar-d18f.onrender.com](https://mortar-d18f.onrender.com), on simulated data only. The demo clock is 18 September 2026.
- **Driver's Inputs:** the [Input Card](input-card.md), word for word.
- **Questions:** the [Question Sheet](question-sheet.md).

Every spoken line below is written in full. The word count beside each slide is at 130 words a minute; the times are where each slide starts and ends.

Contents:

1.  [Run Of Show](#run-of-show)
1.  [What The Brief Asks](#what-the-brief-asks)
1.  [Roles](#roles)
1.  [Before The Slot](#before-the-slot)
1.  [Talk Track](#talk-track)
1.  [Backup Slides](#backup-slides)
1.  [Fallbacks](#fallbacks)
1.  [Word Budget](#word-budget)
1.  [Evidence And Assumptions](#evidence-and-assumptions)
1.  [Know The Company](#know-the-company)
1.  [Do Not Say](#do-not-say)

## Run Of Show

| Time          | Part                                                 | Slides and beats                                             | Words |
| ------------- | ---------------------------------------------------- | ------------------------------------------------------------ | ----- |
| 00:00 – 01:30 | Who we are, and a question for the room              | 1 Team, 2 Problem Statement                                  | 178   |
| 01:30 – 02:30 | Who it is for, and how it works                      | 3 Target Users, 4 How It Works                               | 118   |
| 02:30 – 12:10 | Live: the finals path, then what changed             | 5 Live Demo, beats 1 to 5, 6 Innovation                      | 790   |
| 12:10 – 15:10 | Under the hood, Mortar AI, and where AI is premature | 7 Technical Architecture, 8 Mortar AI, 9 How Mortar AI Works | 369   |
| 15:10 – 18:00 | The number, the 12-week pilot and the ask            | 10 Impact, 11 The Pilot, 12 Try Mortar                       | 353   |
| 18:00 – 20:00 | Spare                                                | Questions first; beat 6 only if time is left                 | 0     |

## What The Brief Asks

Each point of the [problem statement](/docs/research/source/problem-statement.md), and where the pitch answers it.

| The brief asks                                                                                                       | Where the pitch answers it                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What causes booking leakage, in order of size, and how you know                                                      | Slide 2: the five causes ranked by eight practitioners, REHDA's 38%, and the pilot's weeks 1 to 2 rebuilding Chin Hin's own order                                                                                                                    |
| Where bookings get stuck or lost                                                                                     | Slide 2: five of eight say credit assessment; beats 1 and 3 show a booking waiting on a bank and an approved loan with no SPA date                                                                                                                   |
| One practical change with a measurable number                                                                        | Beat 5 and slide 10: a fast second bank after a rejection, four more SPAs per 20 eligible bookings at a 20-point lift                                                                                                                                |
| How the expected impact was derived                                                                                  | Beat 5 and slide 10: 20 eligible × 20 points = 4, marked as an assumption the pilot measures                                                                                                                                                         |
| Sales, Loan and Legal brought together for a clear view of expected conversion                                       | Slides 3 and 6, beats 2, 3 and 5: one record across three desks, and a forecast from confirmed updates                                                                                                                                               |
| Where AI genuinely helps, across systems, WhatsApp, scanned documents and staff knowledge, and where it is premature | Slides 8 and 9: Jev reads messages against the case file with set questions, documents are read on the server with Gemini as backup, and Gemini answers staff, on a cloud or in-house model; slide 8's script: the forecast is where AI is premature |
| A working build a Sales Administration Executive uses day to day                                                     | Slide 5 and beats 1 and 2: Nurul's own queue on the live site                                                                                                                                                                                        |
| The tension between Sales and Finance                                                                                | Slide 10's "For Finance" card, slide 11's "nothing gates a booking" for Sales                                                                                                                                                                        |
| 12 weeks, no new CRM, consultant or vendor                                                                           | Slide 11: one project, one admin, on the website as built, any AI provider IT approves                                                                                                                                                               |
| One number, read within one quarter                                                                                  | Slide 10: the 30-day verified SPA rate                                                                                                                                                                                                               |

## Roles

| Role      | Does                                                                                     | Name |
| --------- | ---------------------------------------------------------------------------------------- | ---- |
| Presenter | Speaks every line, faces the room, never touches the laptop                              |      |
| Driver    | Works the laptop in silence, follows the clicks in order, never narrates                 |      |
| Timer     | Holds the clock and the fallbacks; shows the presenter the time at 6:00, 13:00 and 17:00 |      |

Nobody narrates a click. When the presenter says "Watch the case", the driver has already clicked.

Before rehearsing, each pitcher runs the Guided Tour once per profile: the Take A Guided Tour button, bottom right of every screen, then Start Tour. It is not on stage.

The team slide shows each member's name and GitHub handle. Write who takes which role into the Name column of the room copy.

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

### 1. Team: 00:00 – 00:20, 39 Words

**Presenter:** "Good afternoon. We are Team Problem Solvers, and this is Mortar. Booked is not sold; signed is. Mortar shows who moves next on every booking, and how many will sign. Before we show you, a question for the room."

**Why it works:** the room hears the product in one line, then the hook.

**Check before rehearsal:** the four names and handles on the slide.

### 2. Problem Statement: 00:20 – 01:30, 139 Words

**Presenter:** "A show of hands. Who in this room could say, today, how many of this month's bookings will reach a signed SPA?"

Pause two seconds.

**Presenter:** "Keep your hand up if you could say who is chasing each one."

Pause two seconds while the hands drop.

**Presenter:** "That is the gap. A booking is a promise; only a signed SPA is a sale. In between, Sales, Loan Admin and Legal pass one file around, while finance still plans on bookings. So what leaks? For homes of five to seven hundred thousand ringgit, banks reject thirty-eight percent of loans. We asked eight practitioners to rank the causes. Loan rejection came first, then buyers who withdraw and missing documents, then valuations. Five of eight say bookings stall at the bank's credit assessment. Eight people are not Chin Hin's records, so the pilot's first two weeks rebuild this order from your own closed files."

**Why it works:** the room commits to an answer before we make a claim, then hears the leakage in order and how we know it.

**Check before rehearsal:** the 38% reads REHDA, 2H2025, public; the ranking reads surveyed, n = 8.

### 3. Target Users: 01:30 – 01:55, 53 Words

**Presenter:** "Mortar is for the people who chase. Nurul, a sales admin, starts each morning not knowing which buyer to call. Mei Ling in Loan Admin waits on banks. Arvind in Legal books the signings. And Robert, the manager, has to tell finance how many will sign. Each opens Mortar to one list: theirs."

**Why it works:** four people the judges have met, not a feature list; the same four the demo opens.

### 4. How It Works: 01:55 – 02:30, 65 Words

**Presenter:** "Here is how it works, in three steps. One: a banker, a buyer or a lawyer sends a message, and staff paste it into the case. Two: Mortar AI reads it and proposes what changed, picked from a fixed list. Nothing moves yet. Three: a person confirms, the case names who acts next, and the forecast counts only confirmed updates. AI proposes. A person confirms."

**Why it works:** the rule the demo proves, said once before the demo.

### 5. Live Demo: 02:30 – 02:45, 28 Words

**Driver:** switch to the app window, already on `/chase` as `sales-nurul-aina`.

**Presenter:** "Watch for five things: one list each, an AI that only proposes, one record across three desks, a held unit, and one number. Everything you see is simulated."

**Why it works:** the judges get a checklist to tick off while we demo.

**Check before rehearsal:** the QR code opens the live site.

### Beat 1. Her Morning: 02:45 – 04:00, 88 Words

**Driver:** on `/chase` as `sales-nurul-aina`, the Overview with My Queue. Pause two seconds on the queue. Click Search in the sidebar (or press `/`), type `A-12-03`, choose BK-9001.

**Presenter:** "This is Nurul's morning. Not the whole project. Her queue. Each row is a booking that needs a move from her today, with the reason. Nurul does not hunt through spreadsheets and chat groups to find out who to chase. She also coordinates every booking she sold, so she can open any of them."

**Presenter, as the case opens:** "Raymond Tan, unit A-12-03. Booked sixteen days ago. He applied to Apex Bank, and Apex has not decided after ten working days. The case says what it is waiting on, and who moves next."

**Why it works:** the first screen answers "who do I chase, and why".

### Beat 2. A Message Becomes An Update: 04:00 – 07:00, 214 Words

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

### Beat 3. Three Desks, One Record: 07:00 – 08:45, 147 Words

**Driver:** switch profile to `legal-admin`. Open `/legal`. Pause on the list of approved loans with no SPA appointment. Open BK-9006.

**Presenter:** "Now the legal desk. Same project, same record, a different list: loans that are approved but have no SPA appointment yet. Each one is a sale that is nearly done and can still slip. This is Chen Jia Hao, unit A-23A-02. His loan from Malayan Trust Bank is approved."

**Driver:** click Review Reading.

**Presenter:** "The solicitor wrote to Nurul, on the sales desk, last night: the SPA signing is set for Friday the twenty-fifth at two-thirty. In most companies that message stays in one person's phone. Here it is on the case, and Mortar AI read the date."

**Driver:** Confirm. The date reads 25 September 2026.

**Presenter:** "Legal confirms. The case now shows the appointment, and it leaves the no-appointment list. It is not signed: an appointment is not a signing. If Friday passes unsigned, the case comes back to the top of Legal's list the next working day. Sales, Loan and Legal never had to send each other a spreadsheet."

**Why it works:** the same record crosses three desks with no handover.

### Beat 4. A Held Unit Is Real Stock: 08:45 – 09:45, 64 Words

**Driver:** switch profile to `manager`. Open `/sales-chart`. Click unit A-23A-02 and walk in. Hold for 20 seconds.

**Presenter:** "Now the manager's view. This is the project as stock. Every unit, coloured by how far its booking has got. Here is Chen Jia Hao's unit, A-23A-02. It is held by a booking, and until the SPA is signed, it is stock that is off the market. When a booking stalls, this is what it costs: a real unit that nobody else can buy."

**Driver:** step back out to the building.

**Why it works:** stalled bookings become a unit you can see, not a row.

**Check before rehearsal:** walk into A-23A-02 once before the slot.

### Beat 5. The Number: 09:45 – 11:15, 151 Words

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

### 6. Innovation: 11:15 – 12:10, 98 Words

**Driver:** switch back to the deck, slide 6.

**Presenter:** "What changed? Today the booking lives in a spreadsheet, a copy per desk, and the messages live in WhatsApp and email. None of them reads a message, names who moves next, or counts only what a person confirmed. Mortar does all four, with no new vendor. We do not replace the ERP. The booking register stays the master record; Mortar holds the follow-up between desks. So here is the difference. Sheets, chats and email only store messages, and a chatbot only replies to them. Mortar's AI turns each message into a confirmed update that names who moves next."

**Why it works:** it names the tools the judges' staff use today, and scores none it cannot see: the ERP's booking screens are not public.

### 7. Technical Architecture: 12:10 – 13:15, 130 Words

**Presenter:** "So how is it built? Picture three parts. On the left, what goes in: your staff, your booking sheet and your scanned letters. In the middle, Mortar itself: a React website, one Bun server on Render that checks who is signed in and what each person may see, and a Neon Postgres database that keeps every confirmed update and who confirmed it. On the right, Mortar AI, which only ever runs on our server.

"If the AI goes down, the desks keep working: Mortar shows its last saved answer, and staff can always type the update in by hand. Not built yet: more than one project at once, a manager's audit log and a Malay interface; the pilot needs none of them.

"Now, those two AI boxes on the right."

**Why it works:** three plain parts, left to right, the way the diagram reads; the last line hands over to the next slide.

**Check before rehearsal:** the provider claim is true on `main`.

### 8. Mortar AI: 13:15 – 14:15, 148 Words

**Presenter:** "Mortar AI is two kinds of AI, because staff need two different things.

"First, every message has to become an update. For that we use Jev, from TypeSafe. Jev does not write; it chooses. It picks the answer from a short list, like documents received, and says how sure it is. Because it can only pick from our list, it cannot make up a status, and the software can check and count every answer.

"Second, staff ask questions, like what is this booking waiting on? For that we use Google's Gemini. It writes the answer in plain words, from that person's own bookings, and it cannot change a record.

"One place we do not use AI yet is the forecast: there is no real history to test it on, so it stays simple arithmetic. And both models can run in the cloud, or on Chin Hin's own servers."

**Why it works:** "chooses" and "writes" are words anyone can picture, and they explain why a second, narrower AI does the reading.

**Check before rehearsal:** the live build still reads messages on TypeSafe Jev and answers on Gemini (Settings, System Status). In Slack, Mortar answers as the one profile the Manager chose. The percentages on the slide illustrate a reading; they are not measured scores.

### 9. How Mortar AI Works: 14:15 – 15:10, 91 Words

**Presenter:** "Now let us watch Jev at work, with the banker's message from the demo.

"One: the banker writes, still need three months of slip gaji. Two: Jev reads it the way a person would, Manglish and all, together with the case file, and ticks the boxes we wrote: documents requested, payslip, Loan Admin next. Three: a person looks at the ticks and confirms. If Jev is not sure, the update is flagged for a closer look. Four: Mei Ling sees chase the payslips on her list, and the forecast counts it."

**Why it works:** it replays a message the room already saw in the demo, in four plain steps, so people picture Jev correctly: it reads like a person, but can only tick boxes the team wrote.

**Check before rehearsal:** the form on the slide is an illustration of a reading for the banker's message on BK-9001, not a recorded one.

### 10. Impact: 15:10 – 16:10, 123 Words

**Presenter:** "One measure judges all of this: the thirty-day verified SPA rate. Of the bookings made in a period, how many signed within thirty days, with cancellations kept in and every signing checked by Legal. In our simulated data, eleven of twenty-five: forty-four percent. The forecast expects about twenty-one SPAs by day thirty, likely seventeen to twenty-five, added up from similar past bookings. The change to test: after a bank rejects, get the buyer to a second bank, fast. If that lifts the second-bank signing rate by twenty points, that is four more SPAs for every twenty eligible bookings. That lift is an assumption the pilot measures. Thirty days lets a cohort be read inside one quarter. It measures a contract secured, not cash."

**Why it works:** the problem statement asks for one change with a number and its derivation; this slide is that number, and it closes the opening question.

**Check before rehearsal:** every number on the slide carries its source and is marked public, simulated or an assumption.

### 11. The Pilot: 16:10 – 17:20, 148 Words

**Presenter:** "Here is how the pilot runs, on the website you just saw: twelve weeks, one project, one sales admin, no new vendor.

"Weeks one and two: we import a mature intake from your booking register and reconcile it with the SPAs actually signed, with Loan and Legal. That gives Chin Hin's own leakage order, and one change to test.

"Weeks three and four: one admin runs her day from Mortar's list. Messages go in, a person confirms each change, and nothing gates a booking.

"Weeks five to eight: eligible bookings are allocated in advance, within each booking week, to assisted or ordinary follow-up.

"Weeks nine to twelve: we compare the two groups' thirty-day verified SPA rate, and day-sixty conversion to tell extra signings from faster ones.

"Before we enrol anyone, we agree the smallest gain worth having. Too small or too uncertain, and we do not roll out."

**Why it works:** it shows how the pilot runs on the website itself, and answers "how do you prove it" and "when would you stop" before they are asked.

**Check before rehearsal:** the slide shows Chin Hin's data going into the website, the desks working from it, and the four phases.

### 12. Try Mortar: 17:20 – 18:00, 82 Words

**Presenter:** "Three things to take away. One record for Sales, Loan and Legal, that shows who moves next. An AI that proposes, and a person who confirms. And one number, the thirty-day verified SPA rate, tested in a twelve-week pilot.

"Our ask is small: one named coordinator, one mature project cohort, and Legal's access to signing evidence. We started with a question: how many will sign, and who is chasing each one? Mortar answers both. Booked is not sold. Signed is. Thank you."

Hold three seconds on the QR codes.

**Why it works:** the room leaves with three points and the ask, and the close repeats the opening line and question.

**Check before rehearsal:** both QR codes open, and the timer shows 18:00 or less.

## Backup Slides

Shown only when a question needs one: press `End`, then the left arrow. Each answer below is said once, then back to the questions.

### B1. Security

**Presenter:** "Today the sign-in is a demo picker, but the server enforces each profile's access with a signed session, from confirmed case data only, and the keys never reach the browser. Production adds single sign-on, agreed processing and retention, and a written plan under the PDPA."

### B2. The Forecast

**Presenter:** "The forecast is arithmetic, not a model. For each live booking we find similar past bookings, at the same stage and age, take their thirty-day rate, and add up the chances. It gives a sum and a range, never a promise that a named booking signs. Back-tested at 19 August, it expected 9.9 and 10 signed, on simulated history."

### B3. Pilot Design

**Presenter:** "Bookings are allocated in advance, within each booking week, and compared by first allocation, with withdrawals and lapses kept in. Day-sixty conversion tells extra signings from faster ones. We track booking volume and staff minutes beside conversion, and we agree the stop rule before we enrol."

### B4. AI Providers

**Presenter:** "Reading runs on a cloud API or a model the company hosts itself, by one setting, with saved answers when it is down. Ask Mortar AI and document reading run on Gemini or any OpenAI-compatible endpoint. Agents and Slack read through read-only doors, as one profile. Staff can always record an update by hand."

### B5. Demo Screens

**Driver:** if the live site stalls, stay on this slide.

**Presenter:** "While the server wakes, here are the same screens: Nurul's Overview, BK-9001, Legal's no-appointment list and the Forecast."

## Fallbacks

The presenter keeps talking; the driver acts; the timer watches the clock.

| When                                                      | Driver                                                                                  | Presenter says                                                                                |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| The site is slow to load                                  | Wait 10 seconds, then reload once; if still slow, switch to backup slide B5 (press End) | "The demo server sleeps when idle; while it wakes, here is the same screen."                  |
| The pasted reply gets no proposal (Mortar AI unavailable) | Record An Update: Documents Received, Payslip, Apex Bank                                | "When the AI is down, staff record the update by hand. That path is always open."             |
| The proposal is wrong                                     | Dismiss it, then Record An Update with the right values                                 | "A person decides. When the AI is wrong, we dismiss it and record what happened."             |
| The 3D walk-in is blank or stalls                         | Click Grid                                                                              | "Same units, same states, as a grid."                                                         |
| Ask Mortar AI answers "Counted From Your Bookings"        | Leave it on screen                                                                      | "The AI is busy, so Mortar answered from counts of the same bookings. It never makes one up." |
| The agent client fails                                    | Close it and return to the deck                                                         | Nothing about beat 6. Go to slide 6.                                                          |
| A beat has already been done (shared data changed)        | Skip that beat's clicks                                                                 | Say the beat's lines over the backup screenshot.                                              |

Do not debug in front of the room.

## Word Budget

| Part                           | Slides and beats   | Budget | Written |
| ------------------------------ | ------------------ | ------ | ------- |
| Who we are                     | 1, 2               | 195    | 178     |
| Who it is for and how it works | 3, 4               | 130    | 118     |
| Live                           | 5, beats 1 to 5, 6 | 1,000  | 790     |
| Under the hood and Mortar AI   | 7, 8, 9            | 400    | 369     |
| Pilot and ask                  | 10, 11, 12         | 385    | 353     |
| **Total**                      |                    | 2,110  | 1,808   |

Beat 6 is outside the budget. Spare time goes to questions first, and to beat 6 only if time is left. The word counts above are ceilings, not targets: the test is a timed read with the clicks at 18 minutes or less.

## Evidence And Assumptions

| Claim                                          | Kind       | Source                                                                    |
| ---------------------------------------------- | ---------- | ------------------------------------------------------------------------- |
| RM2.2 billion unbilled sales, 30 June 2026     | Public     | CHGP 2Q 2026 results, 27 August 2026                                      |
| Six to twelve weeks a booking can hold a unit  | Brief      | Chin Hin challenge brief, bracketed as a range                            |
| 38% loan rejections, RM500k–700k homes, 2H2025 | Public     | REHDA Property Industry Survey, March 2026                                |
| 7 of 8 name loan rejection the biggest cause   | Survey     | Practitioner survey, n = 8, mixed roles                                   |
| 5 of 8 say bookings stall at credit assessment | Survey     | Practitioner survey, n = 8                                                |
| Withdrawal and missing documents 5 of 8 each   | Survey     | Practitioner survey, n = 8, named in the top three causes                 |
| Valuation shortfall 3 of 8, slow bank 1 of 8   | Survey     | Practitioner survey, n = 8, named in the top three causes                 |
| 20.8 expected SPAs by booking day 30, 17–25    | Prototype  | Simulated; 50 bookings' chances added up; moves as the demo runs          |
| Aster Heights: 936 units, 148 bookings         | Prototype  | Simulated layout; real inventory comes from the developer's unit register |
| 11 of 25 signed by day 30 (44%), 23 Jul–19 Aug | Prototype  | Simulated; Forecast's 30-Day SPA Rate, exits kept in the count            |
| 2,668 automated tests pass, 204 more in CI     | Prototype  | `bun run test` on 8d160db; the database suites run in CI                  |
| Reading on TypeSafe Jev, answers on Gemini     | Prototype  | `/api/health` on the live site: `jev` true, `gemini-3.5-flash-lite`       |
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
- That a Slack message becomes an update. In Slack, Mortar answers questions as one profile and receives the weekly summary; it changes nothing.
- That Mortar AI and Ask Mortar AI are two separate AIs. Mortar AI reads and answers; Ask Mortar AI is the panel where staff ask.
