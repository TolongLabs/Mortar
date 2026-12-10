# Finals Refinement Pass

The run spec for the work before the final presentation on 15 December 2026. An orchestrator agent executes against this file with its fanout workers. Progress, questions and results go on the issues; this file holds the plan and the rules and is not a log.

Contents:

1.  [Goal](#goal)
1.  [Decisions Already Made](#decisions-already-made)
1.  [Rules For The Orchestrator](#rules-for-the-orchestrator)
1.  [Branches And Merging](#branches-and-merging)
1.  [Screen Audit](#screen-audit)
1.  [Track A: Frontend Revamp](#track-a-frontend-revamp)
1.  [Track B: AI And Connectors](#track-b-ai-and-connectors)
1.  [Track C: Demo And Pitch](#track-c-demo-and-pitch)
1.  [Order And Cut Line](#order-and-cut-line)
1.  [Out Of Scope](#out-of-scope)
1.  [Pull Requests On Hold](#pull-requests-on-hold)

## Goal

The sponsor's problem statement is `docs/research/source/problem-statement.md`. Mortar already answers its operational half: one case record for Sales, Loan and Legal, a morning queue, and AI that proposes while a person confirms. This pass closes four gaps:

1.  **The screens are cluttered.** The users are busy, non-technical sales staff with little patience. Each screen must show one job and one primary action.
1.  **No number is attached to a change.** The problem statement asks for one practical change with a measurable number and its derivation. The app computes the inputs and shows none of it.
1.  **The AI layer is fixed to one provider and has one door.** It must move between a cloud provider and a self-hosted model, and agents must be able to read Mortar through MCP.
1.  **The demo material is stale.** The script runs 22 minutes for a 20-minute slot and the scripted walk is broken in five steps.

The parent issue is #270. Every item below names its ticket.

## Decisions Already Made

The owner made these. Do not reopen them.

- **A number goes on screen.** It lives in the revamped Manager Forecast (#256): one scenario, labelled a planning assumption. No figure is called cash, revenue or a recovered amount.
- **No code freeze.** Work ships as fast as it is ready. The presentation runs from the live site, so the build presented is the build last rehearsed.
- **The 3D walk-in stays in the demo.** It gets minor changes only (#258).
- **MCP is approved as a second access path,** read-only and token-gated (#264).
- **Review is optional.** The ruleset on `main` requires no approval. Auto-merge is on.
- **Figma comes first for the revamp.** The current screens are drawn on the Website page, then the revamp on a separate PROPOSED page past the divider (#252).

## Rules For The Orchestrator

- **Read the repository rules first.** `CLAUDE.md` imports them. `docs/agents/invariants.md` holds everywhere. Read `.claude/rules/frontend.md`, `server.md`, `core.md`, `security.md` or `supply-chain.md` before editing that area.
- **The Figma gate holds.** No revamp code for #253 to #257 starts until the owner has written approved on the proposed frames in #252. Track B, #259, #266 and #267 do not wait for it.
- **Design work never goes to a fanout worker.** Workers take fully specified, mechanical chunks. The orchestrator reviews every patch and runs every check itself.
- **At most 5 fanout workers at once.**
- **One owner per file set.** Each ticket's File Scope is its lane. Two workers never edit the same file in the same hour. #253 lands first and alone.
- **Every pull request carries the header** from `.github/PULL_REQUEST_TEMPLATE.md`, with before and after screenshots for a UI change, taken from a running build.
- **`bun run verify` is green before a pull request opens.** Never lower the floor: no new suppression, skipped test, deleted assertion or empty `catch`. Only the owner adds a `Floor-Guard-Allow` trailer.
- **Prove it on the real surface.** Run the app and exercise the changed flow. Say what was and was not exercised.
- **UI is done when** `/impeccable audit` and `break-ui` have run on each changed screen and the screen matches its approved Figma frame.
- **A decision between options gets a record** in `docs/decisions/`, in the same pull request. Behaviour changes update the matching `docs/architecture/` file.
- **Synthetic data only.** No real buyer name, IC or phone number anywhere, including screenshots.
- **No em dash and no emoji,** in code, docs or text the app shows.
- **Do not name the sponsor** in any issue, pull request, commit or new file. The repository is public. Say "the sponsor".
- **Server-side changes that touch access, buyer data or AI** are reviewed by `buyer-data-auditor` and `api-security-reviewer` before they merge.
- **Check current documentation before using a library** that the code does not already use.
- **Stop and ask the owner** when a ticket's acceptance criteria cannot be met as written, when a check must be weakened to pass, or when a change would break an invariant.

## Branches And Merging

`main` deploys the live site on every merge that touches code. The ruleset on `main` allows pull requests only and requires one check, `Lint, typecheck, unit tests, build`, which takes about 4 minutes.

| Work                              | Branches from | Merges into | How                                                                 |
| --------------------------------- | ------------- | ----------- | ------------------------------------------------------------------- |
| Track A frontend (#253 to #260)   | `revamp`      | `revamp`    | Pull request, squash                                                |
| `revamp` batch                    | `revamp`      | `main`      | Pull request, merge commit, `gh pr merge --auto --merge`            |
| Track B server (#261, #263 to #265) | `main`      | `main`      | Pull request, squash, `gh pr merge --auto --squash --delete-branch` |
| #262 (touches the case page)      | `revamp`      | `revamp`    | Pull request, squash                                                |
| Track C (#266 to #269, #272)            | `main`        | `main`      | Pull request, squash                                                |

- **Batches.** `revamp` reaches `main` two or three times a day, each time at a point where the demo path works end to end. A batch uses a merge commit so `revamp` and `main` do not diverge. Never squash a batch.
- **Keep `revamp` current.** Merge `main` into `revamp` after each Track B or Track C merge. Do not rebase `revamp`.
- **After each deploy** run the smoke path (#266) against the live site, once it exists. A red smoke run is fixed before the next batch.
- **Record the rehearsed commit.** After each full rehearsal, write the commit on #269. That is the rollback target.
- **Never delete `revamp`** until the owner says so.

## Screen Audit

Measured on the live build at 1440 by 900, 10 December 2026.

| Screen               | Buttons in `main` | Headings | What competes for attention                                                                                                    |
| -------------------- | ----------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Shell                | n/a               | n/a      | Seven unlabelled icons for a Sales Admin, nine for a Manager; a dotted background; four header icons                           |
| Today (Sales Admin)  | 82                | 4        | Three tiles, three tabs, two filters; most rows belong to another desk; a reading button on nearly every row                  |
| Case                 | 30                | 12       | Five actions above the fold; an illustrated journey that takes half the screen; four tabs below it                             |
| Forecast (Manager)   | 11                | 5        | Five reports, four tiles, a chart, stage bars, a check and a table at once; no ringgit value; the 44% rate sits third in a rail |
| Bookings             | 48                | 2        | Two tiles, a collapsed panel, a filter button, search, eight columns                                                           |
| Legal                | 38                | 3        | Two queues with row actions                                                                                                    |
| Upload Document      | 1                 | 1        | Calm already                                                                                                                   |
| Add Bookings         | 7                 | 3        | Calm already                                                                                                                   |

Counting rule, used again in the acceptance criteria: `document.querySelectorAll('main button, main [role=button]').length` on first load, signed in as `sales-nurul-aina` unless a ticket says otherwise.

## Track A: Frontend Revamp

The approach is subtractive. Remove, merge and demote on the components that already exist. Do not rebuild the table pattern, the tokens or the component library.

**Principles, in order:**

1.  One job per screen, and one primary action.
1.  A person sees their own work first.
1.  Everything coming in (a message, a document, a booking, a sheet) enters through one Add menu.
1.  Detail sits behind the row or the card, one click away.
1.  A number has one short label and no sentence under it.

**A0, Figma (#252).** Draw every current screen on the Website page from the live build. Then draw the revamp on a page whose name ends in PROPOSED, placed after the divider: the shell with the Add menu, Today, Case and Manager Forecast. Use only the variables and styles on the Design System page. The owner approves in the file. This runs in its own session.

**A1, shell (#253).** Labelled navigation. A Sales, Loan or Legal Admin sees their desk, Bookings and Sales Chart. A Manager sees Today, Team, Forecast, Sales Chart and Bookings. Upload Document and Add Bookings leave the navigation and join the Add menu. Forecast for the desks and Settings for everyone move to the account menu. `PERSONA_PAGES` in `frontend/src/lib/persona.tsx` keeps driving both the sidebar and the route guard. Plain background.

**A2, Today (#254).** One list. Default to the signed-in person's items. Each row: unit and buyer, blocker, owner, one action. Readings, the Mortar AI alternative and bulk tools move inside the opened row or behind selection. One figure at most.

**A3, Case (#255).** One next-step card with one primary button, one Add Update control, a five-step journey bar, then the timeline. Bank applications, documents, team, financing risk and tasks sit below as collapsed sections.

**A4, Manager Forecast (#256).** The decision page. Top to bottom:

1.  **The one number:** 30-day verified SPA rate, with numerator, denominator and cohort dates. Use the wording "recorded" until Legal has audited the signings.
1.  **Booked against expected:** booked value, and expected-to-sign value by each booking's day 30, which is the sum of price times signing chance over the same eligible bookings. The range stays in units. The difference includes bookings that sign later, so never call it lost.
1.  **What To Change:** one scenario. After a first rejection, the Loan Admin reviews each willing buyer for a second bank. Show the observed counts from `forecastInsights()` (signed, resolved, pending), the count of live eligible bookings, and a sensitivity table: for every 20 eligible bookings, 5 points more is 1 more SPA by day 30, 10 points is 2, 20 points is 4. Label the lift a planning assumption that a pilot measures.
1.  The existing reports, behind the lead.

Do not surface `leakage()` unchanged: it counts parallel applications as retries. Rewrite the line in `LostReport.tsx` that says no recoverable units are forecast. This is a figure shown to a manager, so the rule in `REVIEW.md` applies: every figure states its sample and how it is counted.

**A5, remaining screens (#257).** Bookings, Legal, Team and Settings follow the same principles.

**A6, walk-in cover (#258).** A cover with a short label from the click until the first interior frame. No change to how the room is prepared. Under 150 lines. Do not merge or copy pull request #246.

**A7, honesty markers (#259).** The header shows the demo date, read from `REFERENCE_DATE`, and that the data is simulated. The sign-in page says the profiles are a demo stand-in for company single sign-on.

**A8, reconcile (#260).** After the build: `docs/DESIGN.md`, the Figma Design System page and the Website page match what shipped, and the screenshots under `docs/assets/screens/` are retaken.

## Track B: AI And Connectors

Server-side and independent of the Figma gate, except #262.

**B1, provider swap (#261).** `AI_PROVIDER`, `AI_BASE_URL`, `AI_MODEL` and `AI_API_KEY`, read by the server only. Unset keeps Gemini. The second adapter speaks the OpenAI-compatible chat format, which a self-hosted model server can provide. Both adapters sit behind the interface `server/src/assistant/gemini.ts` already exposes to `index.ts`, and the existing assistant tests run against both. Settings System Status names the provider. Jev already moves to a self-hosted model through `JEV_PROXY_URL`; say so in `docs/architecture/mortar-ai.md` and rewrite decision record 0018.

**B2, follow-up draft (#262).** A fixed template per blocker kind, in English and Bahasa Malaysia, filled from the case. The person reads it, copies it and sends it in their own channel. No IC or phone number in a draft. Mortar sends nothing.

**B3, channel webhook (#263).** The address comes from `MORTAR_CHANNEL_WEBHOOK_URL` only. No screen accepts an address, because any visitor can pick Manager on the public demo. The payload is plain text with totals and booking ids, so it works with the incoming webhooks of the common team chat tools. A failed post never fails the request.

**B4, MCP endpoint (#264).** `/api/mcp`, built on `@modelcontextprotocol/server`. It registers the read-only tools in `server/src/assistant/tools.ts` and nothing that writes. It is off unless `MORTAR_MCP_TOKEN` is set. Every call runs as one configured profile through `scopeSnapshot`, with the same contact masking as `GET /api/snapshot`. This adds a second access path beside the session cookie, so the pull request adds a decision record and amends the access line in `docs/agents/invariants.md`. Read `.claude/rules/security.md` and `.claude/rules/supply-chain.md` first, and check the package's current documentation and each client's sign-in rules before building.

**B5, response headers (#265).** `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy` and a frame-ancestors rule. No content security policy on the app shell in this pass.

**Not in this track:** an AI or machine-learned forecast. The problem statement asks where AI is premature, and the arithmetic forecast is the answer.

## Track C: Demo And Pitch

**C1, smoke path (#266).** `scripts/demo/walk.mjs` becomes a test of the finals path. It asserts the case, the bank and the resulting state at each step, signs in through `mortar.profile`, and restores what it changes.

**C2, fixtures (#267).** Every sample document and pasted message lands on its story booking with the outcome the script states. Confirm first whether the sample offer letter names a bank that has an application on its booking.

**C3, deck and script (#268).** Run of show for 20 minutes:

| Minutes | Part                                                                                                                 |
| ------- | -------------------------------------------------------------------------------------------------------------------- |
| 1       | Hook: booked is not sold                                                                                             |
| 12      | Live: a Sales Admin morning, a Legal appointment confirmed from a solicitor's message, the Manager's Forecast        |
| 2       | Limits: where AI helps and where it is premature; prototype against production                                       |
| 3       | The 12-week pilot and the ask: one coordinator, one mature cohort, access to signing evidence                        |
| 2       | Spare                                                                                                                |

**Deck rules.** Every slide uses one frame: a section tag, a two-line headline with the second line highlighted, one hero number or diagram, and a takeaway bar. No slide carries more than 120 words. Every number shows its source and date. The deck has a team slide, a comparison against what staff use today, the number slide, a demo cue slide with a QR code and a watch-for line, and a close that states the ask. The This Week slide goes.

**Script rules.** Every spoken line is written word for word, with a time range and a word count per slide: about 2,300 spoken words at 130 words a minute. One presenter speaks and faces the room; one driver works the laptop in silence. Each demo beat lists the page, the driver's clicks in order, the presenter's lines and a time, after a setup list and an input card. The walk-in, Ask Mortar AI and the document upload each have a written fallback. The opening asks the room a question, and one beat lets a judge choose or say when.

Two profile switches at most. The 3D walk-in gets about 20 seconds, on a unit visited once beforehand. Every number names its source and whether it is public, surveyed or simulated.

**C4, runbook and rehearsal (#269).** One page: reset steps, warm-up, when to set `MORTAR_DEMO_RESET=off`, how to roll Render back to the last rehearsed commit, and the fallbacks. Three timed full runs on the live site are recorded on the issue.

**C5, question sheet and backup slides (#272).** One sheet for the 10 minutes of questions: one sentence per answer and where to show it in the app, grouped by sales, finance, IT and the pilot, with a numbers-to-know table. An answer that is not yet true starts with "not yet". Backup slides follow the close: security and the production path, how the forecast is counted, the pilot design, and the AI providers with the agent endpoint. The question list leaves the script. One timed question drill is recorded on the issue.

## Order And Cut Line

1.  #252 (Figma) and, in parallel, #261, #264, #265, #267 and #259.
1.  #253, alone.
1.  #254, #255 and #256 in parallel, one owner each. #262 follows #255. #258 any time after #253.
1.  First `revamp` batch to `main` once Today, Case and Forecast work together. Then #266.
1.  #263, #257, #268, #272, #269, then #260.

If time runs short, drop in this order: #260, #263, #257, #265, #261. Never drop #253 to #256, #259, #266, #267, #268, #269 or #272.

## Out Of Scope

Each of these is one honest line on a "prototype against production" slide, and nothing more this week:

- Real single sign-on
- More than one project per deployment
- Re-importing a sheet as an update
- A Manager audit log screen
- A Bahasa Malaysia interface
- General API throttling
- Any rewrite of how the 3D interior is prepared or drawn

## Pull Requests On Hold

Pull requests #218, #220, #221, #222, #242, #243 and #246 are on hold until after 15 December, with the reason on each. Do not merge, rebase or copy from them. Only the owner lifts a hold.
