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
| 01:30 – 02:30 | Who it is for, and how it works                      | 3 Target Users, 4 How It Works                               | 126   |
| 02:30 – 12:10 | Live: an email in, approvals, two doors              | 5 Live Demo, beats 1 to 6, 6 Innovation                      | 496   |
| 12:10 – 15:10 | Under the hood, Mortar AI, and where AI is premature | 7 Technical Architecture, 8 Mortar AI, 9 How Mortar AI Works | 393   |
| 15:10 – 18:00 | The number, the 12-week pilot and the ask            | 10 Impact, 11 The Pilot, 12 Try Mortar                       | 353   |
| 18:00 – 20:00 | Spare                                                | Questions first                                              | 0     |

## What The Brief Asks

Each point of the [problem statement](/docs/research/source/problem-statement.md), and where the pitch answers it.

| The brief asks                                                                                                       | Where the pitch answers it                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What causes booking leakage, in order of size, and how you know                                                      | Slide 2: the five causes ranked by eight practitioners, REHDA's 38%, and the pilot's weeks 1 to 2 rebuilding Chin Hin's own order                                                                                                                    |
| Where bookings get stuck or lost                                                                                     | Slide 2: five of eight say credit assessment; beat 1 shows a booking waiting on a bank and the message that changes who moves next                                                                                                                   |
| One practical change with a measurable number                                                                        | Beat 6 and slide 10: a fast second bank after a rejection, four more SPAs per 20 eligible bookings at a 20-point lift                                                                                                                                |
| How the expected impact was derived                                                                                  | Beat 6 and slide 10: 20 eligible × 20 points = 4, marked as an assumption the pilot measures                                                                                                                                                         |
| Sales, Loan and Legal brought together for a clear view of expected conversion                                       | Slides 3 and 6, beats 1 to 4 and 6: one record that every desk, Slack and agents read, and a forecast from confirmed updates                                                                                                                         |
| Where AI genuinely helps, across systems, WhatsApp, scanned documents and staff knowledge, and where it is premature | Slides 8 and 9: Jev reads messages against the case file with set questions, documents are read on the server with Gemini as backup, and Gemini answers staff, on a cloud or in-house model; slide 8's script: the forecast is where AI is premature |
| A working build a Sales Administration Executive uses day to day                                                     | Slide 5 and beats 1 to 3: Nurul's case and queue on the live site                                                                                                                                                                                    |
| The tension between Sales and Finance                                                                                | Slide 10's "For Finance" card, slide 11's "nothing gates a booking" for Sales                                                                                                                                                                        |
| No authority over the sales director, bankers or solicitors                                                          | Beat 1: a banker only copies Mortar's address on an email; everyone else's messages are pasted by staff; nothing asks them to sign in                                                                                                                |
| Not a dashboard someone has to open                                                                                  | Beats 1 and 4: the email reaches the case with no click, and Slack answers and takes approvals where the team already talks                                                                                                                          |
| 12 weeks, no new CRM, consultant or vendor                                                                           | Slide 11: one project, one admin, on the website as built, any AI provider IT approves                                                                                                                                                               |
| One number, read within one quarter                                                                                  | Slide 10: the 30-day verified SPA rate                                                                                                                                                                                                               |

## Roles

| Role      | Does                                                                                              | Name |
| --------- | ------------------------------------------------------------------------------------------------- | ---- |
| Presenter | Speaks every line, faces the room, never touches the laptop                                       |      |
| Driver    | Works the laptop in silence, follows the clicks in order, never narrates                          |      |
| Sender    | Sends the banker's email on the Presenter's cue ([steps](input-card.md#beat-1-the-bankers-email)) |      |
| Timer     | Holds the clock and the fallbacks; shows the presenter the time at 6:00, 13:00 and 17:00          |      |

Nobody narrates a click. When the presenter says "Watch the case", the driver has already clicked.

Before rehearsing, each pitcher runs the Guided Tour once per profile: the Take A Guided Tour button, bottom right of every screen, then Start Tour. It is not on stage.

The team slide shows each member's name and GitHub handle. Write who takes which role into the Name column of the room copy.

## Before The Slot

The 10 minutes before the slot, in order. The full day-before and hour-before steps are in the rehearsal runbook (#269). The demo runs on dev1, reached over RDP from the team laptop.

1.  RDP into dev1. Open, in this tab order: Proton (Nurul Aina's inbox), Mortar on BK-9001 signed in as `sales-nurul-aina`, Slack on `#bk-desk`, and a terminal with Claude Code. Open the deck full screen on slide 1.
1.  Five minutes before, warm the live site, then check that `/api/health` shows `emailIntake`, `slackAssistant`, `mcp` and `mcpSignIn` as `true`.
1.  As Manager, Settings: Delete Demo Data, then Add Demo Data. Check that BK-9001 holds no message from the banker.
1.  Delete the Slackbot tips in `#bk-desk`.
1.  The Sender follows [Sender, Before The Slot](input-card.md#sender-before-the-slot): the draft is saved, unsent, with the addresses from the printed stage sheet.
1.  Give the Driver the [Input Card](input-card.md)'s four pastes and questions.
1.  Proton does not always show new mail by itself: refresh it once before the slot.
1.  Close every notification. Put the PDF of the deck on the desktop as the backup.
1.  Connect the agent client while the browser is still signed in as Manager, so it reads every booking. In an empty folder:

    ```sh
    claude mcp add --transport http mortar https://mortar-d18f.onrender.com/api/mcp
    ```

    Then start the client limited to Mortar's tools:

    ```sh
    claude --setting-sources project --allowedTools mcp__mortar --disallowedTools "Bash Read Grep Glob WebFetch WebSearch Write Edit" --model haiku
    ```

    Run `/mcp`, choose `mortar`, Authenticate, then Allow on Mortar's Connect An AI App page. `/mcp` shows it connected. Then switch the browser back to `sales-nurul-aina`; the app keeps the Manager's view.

    The flags keep the client to Mortar's tools; without them it can read the machine's own notes into the answer. The demo data is as of 18 September 2026, so the client may remark that day counts do not match today's date.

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

### 4. How It Works: 01:55 – 02:30, 73 Words

**Presenter:** "Here is how it works, in three steps. One: a banker, a buyer or a lawyer sends a message, and and it reaches the case: an email by itself, a WhatsApp pasted by staff. Two: Mortar AI reads it and proposes what changed, picked from a fixed list. Nothing moves yet. Three: a person confirms, the case names who acts next, and the forecast counts only confirmed updates. AI proposes. A person confirms."

**Why it works:** the rule the demo proves, said once before the demo.

### 5. Live Demo: 02:30 – 02:45, 31 Words

**Driver:** switch to the dev1 window, on BK-9001 as `sales-nurul-aina`.

**Presenter:** "Watch for five things: an email that records itself, a pasted WhatsApp, an AI that asks before it acts, a team bot, and a read-only door for agents. Everything is simulated."

**Why it works:** the judges get a checklist to tick off while we demo.

**Check before rehearsal:** the QR code opens the live site.

### Beat 1. An Email Records Itself: 02:45 – 05:15, 121 Words

**Driver:** on BK-9001. Do not touch Mortar until the judge speaks.

**Presenter:** "This is Raymond Tan, unit A-12-03, booked sixteen days ago and waiting on Apex Bank. Now the banker emails Nurul, the way he always does, and copies Mortar's address. Nobody in this room will paste it."

**Sender:** send the email from the Input Card.

**Presenter, while the message arrives:** "Mortar accepts email from known senders only. A stranger's email is held for thirty minutes for a manager, then its text is deleted."

**Driver:** when the message shows with its Email label, click Review Reading and stop.

**Presenter:** "There it is, marked as email. He wrote: 'Still need latest three months slip gaji ah, current one only got June.' Mortar AI proposes an update: documents requested, a payslip, for Apex Bank. Nothing has changed yet. A person has to confirm."

**Presenter, to a judge:** "Would you tell us when to confirm it?"

**Driver:** when the judge says so, click Confirm.

**Presenter:** "Confirmed. Now the case waits on the buyer's payslip, not on the bank. That changes who chases."

**Why it works:** the message arrives by itself, and the judge's "now" proves a person is in charge.

**Check before rehearsal:** the email reaches the case within 20 seconds, and the proposal names Apex Bank.

### Beat 2. A WhatsApp Reply: 05:15 – 06:45, 65 Words

**Driver:** Add Update, then Paste A Message. Sender Role Buyer, the reply from the Input Card, leave the date and time as filled in. Add Message. Wait for the proposal, then Review Reading.

**Presenter:** "Then the buyer replies on WhatsApp, in Malay. Mortar does not read WhatsApp by itself, so Nurul pastes it, and we say so. 'Slip gaji tiga bulan dah saya hantar.' The payslips are sent. Mortar AI proposes documents received, payslip, Apex Bank. One more check by a person."

**Driver:** Confirm.

**Presenter:** "The payslip request clears. The history keeps who confirmed it, and the bank still decides the loan."

**Why it works:** honest about what is automatic and what is pasted.

**Check before rehearsal:** the reply proposes Documents Received for Apex Bank. If it does not, see Fallbacks.

### Beat 3. Mortar AI Asks Before It Acts: 06:45 – 08:15, 72 Words

**Driver:** open Ask Mortar AI and type the task request from the Input Card. When the card appears, stop.

**Presenter:** "Staff can also ask Mortar AI to do something. Nurul asks for a task for Tan Mei Ling to call the banker on Monday. Mortar AI does not do it. It shows what it wants to do, on which booking, and waits."

**Driver:** pause two seconds, then click Approve. Point at the task on the case.

**Presenter:** "One card, one approval, every time. It expires if nobody answers, and only the person who asked can approve it. Now Mei Ling has a task with a due date."

**Why it works:** the write is visible before it happens.

**Check before rehearsal:** the card names BK-9001 and 21 September 2026.

### Beat 4. The Team Bot In Slack: 08:15 – 09:45, 53 Words

**Driver:** switch to Slack, `#bk-desk`. Send the first mention from the Input Card. Wait for the thread answer.

**Presenter:** "The team already talks in Slack, so Mortar is there as one of them. It answers as Mortar, from every booking, with IC and phone numbers hidden."

**Driver:** send the second mention. Stop on the card.

**Presenter:** "Now Nurul asks it to mark that call done. It asks first, with two buttons. Only Nurul's click counts."

**Driver:** click Approve. Wait for "Done, approved by Nurul Aina".

**Presenter:** "Done, and it says who approved it."

**Why it works:** nobody has to open a dashboard.

**Check before rehearsal:** Nurul's Slack member is linked, and do not read the "no update" day count in the first answer aloud.

### Beat 5. An Agent Reads Mortar: 09:45 – 10:30, 32 Words

**Driver:** switch to the terminal. Ask: "Which bookings are stalled over 10 days?" The answer lists 8 bookings, BK-0024 (57 days) and BK-0113 (54 days) first, from one Mortar tool call.

**Presenter:** "One more door, for staff who already work with AI agents. Copy one line, sign in, click Allow, and Claude Code reads Mortar with your limits. It cannot change a record."

**Why it works:** agents get a door that only reads, as the person who opened it.

**Check before rehearsal:** the answer comes from one Mortar tool call in about 10 seconds.

### Beat 6. The Number: 10:30 – 11:15, 30 Words

**Driver:** switch profile to `manager`, open `/forecast` and stop on the first number.

**Presenter:** "And the question we asked at the start. How many will sign? From confirmed updates only, about twenty-one by day thirty, likely seventeen to twenty-five. It is arithmetic, not AI."

**Why it works:** it closes the loop on the opening question.

**Check before rehearsal:** read the figures on screen against the [Figures Bridge](#figures-bridge).

### 6. Innovation: 11:15 – 12:10, 98 Words

**Driver:** switch back to the deck, slide 6.

**Presenter:** "What changed? Today the booking lives in a spreadsheet, a copy per desk, and the messages live in WhatsApp and email. None of them reads a message, names who moves next, or counts only what a person confirmed. Mortar does all four, with no new vendor. We do not replace the ERP. The booking register stays the master record; Mortar holds the follow-up between desks. So here is the difference. Sheets, chats and email only store messages, and a chatbot only replies to them. Mortar's AI turns each message into a confirmed update that names who moves next."

**Why it works:** it names the tools the judges' staff use today, and scores none it cannot see: the ERP's booking screens are not public.

### 7. Technical Architecture: 12:10 – 13:15, 150 Words

**Presenter:** "So how is it built? Picture three parts. On the left, what goes in: your staff, your booking sheet and your scanned letters. In the middle, Mortar itself: a React website, one Bun server on Render that checks who is signed in and what each person may see, and a Neon Postgres database that keeps every confirmed update and who confirmed it. On the right, Mortar AI, which only ever runs on our server, and three doors: email comes in from known senders, Slack reads and asks before it changes, and agents only read.

"If the AI goes down, the desks keep working: Mortar shows its last saved answer, and staff can always type the update in by hand. Not built yet: more than one project at once, a manager's audit log and a Malay interface; the pilot needs none of them.

"Now, those two AI boxes on the right."

**Why it works:** three plain parts, left to right, the way the diagram reads; the last line hands over to the next slide.

**Check before rehearsal:** the provider claim is true on `main`.

### 8. Mortar AI: 13:15 – 14:15, 152 Words

**Presenter:** "Mortar AI is two kinds of AI, because staff need two different things.

"First, every message has to become an update. For that we use Jev, from TypeSafe. Jev does not write; it chooses. It picks the answer from a short list, like documents received, and says how sure it is. Because it can only pick from our list, it cannot make up a status, and the software can check and count every answer.

"Second, staff ask questions, like what is this booking waiting on? For that we use Google's Gemini. It writes the answer in plain words from that person's own bookings, and a change happens only when that person approves it.

"One place we do not use AI yet is the forecast: there is no real history to test it on, so it stays simple arithmetic. And both models can run in the cloud, or on Chin Hin's own servers."

**Why it works:** "chooses" and "writes" are words anyone can picture, and they explain why a second, narrower AI does the reading.

**Check before rehearsal:** the live build still reads messages on TypeSafe Jev and answers on Gemini (Settings, System Status). In Slack, Mortar answers as Mortar and a change needs the asker's approval. The percentages on the slide illustrate a reading; they are not measured scores.

### 9. How Mortar AI Works: 14:15 – 15:10, 91 Words

**Presenter:** "Now let us watch Jev at work, with the banker's message from the demo.

"One: the banker emails, still need three months of slip gaji. Two: Jev reads it the way a person would, Manglish and all, together with the case file, and ticks the boxes we wrote: documents requested, payslip, Loan Admin next. Three: a person looks at the ticks and confirms. If Jev is not sure, the update is flagged for a closer look. Four: Mei Ling sees chase the payslips on her list, and the forecast counts it."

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

**Presenter:** "Reading runs on a cloud API or a model the company hosts itself, by one setting, with saved answers when it is down. Ask Mortar AI and document reading run on Gemini or any OpenAI-compatible endpoint. Agents read through a read-only door, Slack changes only on the asker's approval, and email comes in from known senders only. Staff can always record an update by hand."

### B5. Demo Screens

**Driver:** if the live site stalls, stay on this slide.

**Presenter:** "While the server wakes, here are the same screens: Nurul's Overview, BK-9001, Legal's no-appointment list and the Forecast."

## Fallbacks

The presenter keeps talking; the driver acts; the timer watches the clock.

| When                                                    | Driver                                                                 | Presenter says                                                                                |
| ------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| The site is slow to load                                | Wait 10 seconds, then reload once; if still slow, show backup slide B5 | "The demo server sleeps when idle; while it wakes, here is the same screen."                  |
| The email is not on the case in 20 seconds              | Follow the Input Card's If It Goes Wrong                               | "Email is slow today; staff can always paste it, and here it is."                             |
| A pasted reply gets no proposal (Mortar AI unavailable) | Record An Update: Documents Received, Payslip, Apex Bank               | "When the AI is down, staff record the update by hand. That path is always open."             |
| The proposal is wrong                                   | Dismiss it, then Record An Update with the right values                | "A person decides. When the AI is wrong, we dismiss it and record what happened."             |
| Slack is slow or down                                   | Make the same request in Ask Mortar AI and approve it there            | "The same question in Mortar itself, with the same approval."                                 |
| An approval fails                                       | Make the change by hand on the case                                    | "A person can always make the change directly."                                               |
| Ask Mortar AI answers "Counted From Your Bookings"      | Leave it on screen and skip to beat 4                                  | "The AI is busy, so Mortar answered from counts of the same bookings. It never makes one up." |
| RDP drops                                               | Run beats 1 to 4 in a browser on the laptop                            | "Same live site, from the laptop."                                                            |
| Agent sign-in fails before the slot                     | Use the connection key, below                                          | Nothing about sign-in.                                                                        |
| The agent client fails                                  | Close it and go to beat 6                                              | Nothing about beat 5.                                                                         |
| A beat has already been done (shared data changed)      | Skip that beat's clicks                                                | Say the beat's lines over the backup screenshot.                                              |

Do not debug in front of the room.

If sign-in fails, connect with the key instead. It is already in dev1's environment as `MORTAR_MCP_TOKEN`; never print it or show it on screen. Save `mortar-mcp.json` with the `${...}` left literal:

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

Then start the client with the same flags, plus `--mcp-config mortar-mcp.json --strict-mcp-config`.

## Word Budget

| Part                           | Slides and beats   | Budget | Written |
| ------------------------------ | ------------------ | ------ | ------- |
| Who we are                     | 1, 2               | 195    | 178     |
| Who it is for and how it works | 3, 4               | 130    | 126     |
| Live                           | 5, beats 1 to 6, 6 | 1,000  | 502     |
| Under the hood and Mortar AI   | 7, 8, 9            | 400    | 393     |
| Pilot and ask                  | 10, 11, 12         | 385    | 353     |
| **Total**                      |                    | 2,110  | 1,552   |

Spare time goes to questions. The word counts above are ceilings, not targets: the test is a timed read with the clicks at 18 minutes or less.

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
| 2,707 automated tests pass, 211 more in CI     | Prototype  | `bun run test` on 1cda14b; the database suites run in CI                  |
| Reading on TypeSafe Jev, answers on Gemini     | Prototype  | `/api/health` on the live site: `jev` true, `gemini-3.5-flash-lite`       |
| MCP: stalled list in about 8 s, 3 turns        | Measured   | 13 Dec dry run on dev1, Haiku, Mortar tools only, about USD 0.003         |
| Jev proposal 1.6 s after Add Message           | Measured   | 13 Dec dry run on dev1                                                    |
| Slack @Mortar answer in under 12 s             | Measured   | 13 Dec dry run on dev1, before the bot identity change                    |
| Email to case time                             | Prototype  | The dry run on dev1 (#508) measures it; quote none before it              |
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
- That Mortar reads WhatsApp automatically, or sends any message. Staff paste WhatsApp messages in; Mortar never sends anything to a client.
- That ChatGPT, Claude Desktop, Codex or Cursor connect to Mortar by sign-in. Only Claude Code is tested.
- That Mortar AI changes records by itself. A person approves every change, one by one.
- That the forecast is AI. It is arithmetic on stage rates, with a range.
- That a signed SPA means cash received, revenue earned or commission payable. Say "SPA execution is the conversion milestone we measure".
- That Available means unsold in Chin Hin's own system. It comes from the prototype's layout; a pilot imports the unit register.
- That Release Review cancels anything, or that two rejections mean release. A person decides; banks apply their own credit policies.
- That a Release Review or Stalled Booking Value figure is a loss, cash or stock days saved. Every money figure there is full booking prices.
- That the named follow-up owner caused the delay. They own the chase.
- That the seven Loan Approved, No SPA Appointment bookings only need a signing date. They have recorded approval and no appointment; Legal checks what still blocks signing.
- That Mortar makes sure every booking has a named person until it signs. It shows who should act next and lets staff assign dated work; the pilot tests whether that produces more timely SPAs.
- That nobody retypes anything. A known sender's email records itself; everything else is pasted or uploaded, and every proposal is checked, bank included, before confirming.
- That Mortar sees a booking before the sheet's required fields exist, or that it gates a booking on financing risk.
- That the Booking Owner picker ranks agencies or salespeople by conversion.
- That the evidence has a name on it as proof of execution. It is a staff-confirmed record; Legal's execution audit is separate.
- That every unsigned day costs a set amount in late-delivery damages.
- That a Slack message becomes an update. In Slack, Mortar answers questions as Mortar, takes approvals and receives the weekly summary.
- That email from anyone reaches a case. A known sender's email that names one booking does; a stranger's waits for a manager to add the sender, and its text is deleted after 30 minutes.
- That Mortar AI and Ask Mortar AI are two separate AIs. Mortar AI reads and answers; Ask Mortar AI is the panel where staff ask.
