# Finals Refinement Pass

The run spec for the work before the final presentation on 15 December 2026. An orchestrator agent executes against this file with its fanout workers. Progress, questions and results go on the issues; this file holds the plan and the rules and is not a log.

Contents:

1.  [Goal](#goal)
1.  [Decisions Already Made](#decisions-already-made)
1.  [Figma Is The Source](#figma-is-the-source)
1.  [Rules For The Orchestrator](#rules-for-the-orchestrator)
1.  [How A Run Goes](#how-a-run-goes)
1.  [Orchestrators](#orchestrators)
1.  [Workers](#workers)
1.  [Worker Brief Template](#worker-brief-template)
1.  [Demo Facts](#demo-facts)
1.  [Known Traps](#known-traps)
1.  [Done](#done)
1.  [Branches And Merging](#branches-and-merging)
1.  [Screen Audit](#screen-audit)
1.  [Tracks](#tracks)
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
- **Implementation runs on AgentRun** with `gpt-6.2-sol` at effort `high`, falling back to `gpt-6.2-astra`. A second opinion comes from a Claude Code subagent on `claude-fable-5-2`. Code review and QA run once per batch on a Claude Code subagent, `claude-opus-5-5`. OMP is not used.
- **Figma comes first for the revamp.** The current screens are drawn on the Website page, and the approved revamp is on the Website v2 page (#252). It is built to `docs/DESIGN.md` and [Figma Is The Source](#figma-is-the-source), under ADR 0031.

## Figma Is The Source

`docs/DESIGN.md` is the written spec. The full source is the Figma file itself: views for every role and state, an `Implementation Note` frame beside a screen where one exists, the motion boards and the prototypes. The file is `https://www.figma.com/design/CTy3FDK15W2QLQmB3h5f1I/Mortar-Design-System`, file key `CTy3FDK15W2QLQmB3h5f1I`.

| Page            | Node    | Holds                                                                                                                                                                  |
| --------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Design System` | `0:1`   | Tokens and components, the Motion board (`172:18016`) and the sidebar motion spec (`169:14888`).                                                                       |
| `Website v2`    | `139:5` | The approved app screens, every screen per role and state, each with an `Implementation Note` frame beside it where one exists.                                       |
| `Website`       | `49:649` | The current build, and the `v2/Ask Mortar AI Modal` set (`171:15536`) in section `171:17734`.                                                                          |

`Website v2` is the approved page. The track brief lists the node IDs to read.

**Order of authority:** the Figma frame decides layout, content and states. `docs/DESIGN.md` decides tokens, rules and motion values. When they disagree, ask the owner.

**Who reads Figma, and how:**

- **The orchestrator and the review subagent** read it through the Figma MCP server (Claude Code plugin `figma@claude-plugins-official`, signed in through `/mcp`). Use `get_screenshot` for the picture, `get_design_context` and `get_metadata` for structure and values, and `get_variable_defs` for tokens. Always pass a node ID from the track brief.
- **Workers never get Figma access.** AgentRun and fanout workers cannot open it. The orchestrator gives each worker a frame bundle in its brief: the frame screenshots as PNG files in the worker's workspace (downloaded from the `get_screenshot` URL), the frame's `get_design_context` output trimmed to that screen, the `Implementation Note` text, and the `docs/DESIGN.md` sections that apply. A brief without the screenshot and the node ID is incomplete.

**Review against Figma:** the review subagent screenshots the built page from `bun run dev` at 1440 x 900 (and 1280 x 720 where a frame exists) for each role, puts it beside the Figma frame screenshot, and lists every difference in layout, copy, tokens, states and motion. A difference is fixed, or recorded in the pull request as intended.

## Rules For The Orchestrator

- **Read the repository rules first.** `CLAUDE.md` imports them. `docs/agents/invariants.md` holds everywhere. Read `.claude/rules/frontend.md`, `server.md`, `core.md`, `security.md` or `supply-chain.md` before editing that area.
- **The Figma gate holds.** No revamp code for #253 to #257 starts until the owner has written approved on the proposed frames in #252. Track B, #259, #266 and #267 do not wait for it.
- **Design work never goes to a fanout worker.** Workers take fully specified, mechanical chunks. The orchestrator reviews every patch and runs every check itself.
- **At most 5 worker runs at once,** shared by all three orchestrators. [Workers](#workers) says which worker does what.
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

## How A Run Goes

```text
                      OWNER
   approves Figma frames (#252)   lifts holds   answers stop questions
                        |
      +-----------------+------------------+
      |                 |                  |
ORCHESTRATOR A    ORCHESTRATOR B     ORCHESTRATOR C
frontend revamp   AI and connectors  demo and pitch
owns `revamp`     branches off main  branches off main
      |                 |                  |
      +-----------------+------------------+
                        |
                 for each ticket
                        |
                        v
  1 CLAIM     comment on the issue, read its brief and the area rules
                        |
  2 GATE      Track A only: is the Figma frame approved?  no -> take another ticket
                        |
  3 SPLIT     cut the ticket into chunks with named file sets
                        |
  4 BUILD     AgentRun worker per chunk (3 at once), or the orchestrator itself
                        |
  5 CHECK     orchestrator reads every patch, applies it, runs `bun run verify`,
              then exercises the flow in a running build
                        |
              fails 3 times, or a check must be weakened -> STOP, ask the owner
                        |
  6 SECOND    Claude Code subagent on claude-fable-5-2 reads the diff
     OPINION  (only for tickets marked Second Opinion)
                        |
  7 OPEN      pull request with the header; auto-merge set
                        |
        +---------------+----------------+
        |                                |
   into `revamp`                    into `main`
   (Track A, #262)                  (Track B, Track C)
        |                                |
        v                                |
  8 BATCH    when the demo path works    |
             end to end on `revamp`      |
        |                                |
  9 BATCH    one Claude Code subagent     |
     REVIEW  reviews the batch, does QA  |
        |                                |
        +---------------+----------------+
                        |
                        v
                 merge to `main`  ->  Render deploys  ->  smoke path (#266)
                        |
                  red -> fix before the next batch
                        |
                        v
          REPORT on the issue: shipped, not exercised, cost, fallbacks
```

## Orchestrators

Three orchestrators run at once, one per track. Each is a Claude Code session started by the owner with this file and its track file.

| Orchestrator | Reads                 | Owns                                            | Branches from |
| ------------ | --------------------- | ----------------------------------------------- | ------------- |
| A            | `finals-track-a.md`   | #253 to #260, #262, the `revamp` branch, batches | `revamp`      |
| B            | `finals-track-b.md`   | #261, #263, #264, #265                          | `main`        |
| C            | `finals-track-c.md`   | #266 to #269, #272                              | `main`        |

#252 belongs to the owner's own Figma session.

**The loop, per ticket:**

1.  **Claim.** Comment "Claimed by orchestrator A" (or B, C) on the issue. Read the ticket's brief in the track file, then the area rules.
1.  **Gate.** Track A screens wait for the owner's "approved" on the matching Figma frame. If it is not there, take a ticket that does not wait.
1.  **Split.** Cut the ticket into chunks one worker can finish alone. Each chunk names its files, and no two live chunks share a file.
1.  **Build.** Dispatch chunks to workers as [Workers](#workers) says, or build it directly when the ticket says so.
1.  **Check.** Read every patch. Apply it yourself. Run `bun run verify`. Start the app and exercise the changed flow as the ticket's Verify steps say.
1.  **Second opinion,** when the ticket is marked for one.
1.  **Open** the pull request with the header and set auto-merge.
1.  **Report** on the issue: what shipped, what was not exercised, each worker run with its cost, and any fallback.

**A lane is a file set.** An orchestrator edits only the files its tickets name. A change needed in another lane's file is a comment on that lane's ticket, never an edit.

**Shared files** are the exception, and each has one owner:

| File                                         | Owner | Others                                             |
| -------------------------------------------- | ----- | -------------------------------------------------- |
| `docs/agents/invariants.md`                  | B     | Ask on #264                                        |
| `docs/DESIGN.md`                             | A     | Ask on #253                                        |
| `docs/architecture/api.md`                   | B     | Ask on the ticket that changes the API             |
| `docs/operations/environments.md`            | B     | C adds its lines through a comment on #261         |
| `frontend/src/components/forecast/`          | A     | B's Send Weekly Summary button (#263) lands after #256, through A |
| `bun.lock`, `package.json` files             | B     | One dependency change in flight at a time          |

**Stop and ask the owner** on the issue, then take another ticket, when:

- three fixes for the same failure have not worked
- a check must be weakened to pass, or a test deleted
- a change would break an invariant in `docs/agents/invariants.md`
- the acceptance criteria cannot be met as written
- a ticket has taken twice its estimate
- a worker run has gone past its cost limit below, or a batch review has run past 40 minutes

## Workers

At most 5 worker runs at once across all three orchestrators together, not 5 each. Before a dispatch, count the live runs with `ar runs list` and `fanout status --brief`.

| Work                                                     | Who does it                                               | Fallback                              |
| -------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------- |
| Implementation from a full brief                         | AgentRun, `gpt-6.2-sol`, effort `high`                    | AgentRun, `gpt-6.2-astra`, `high`     |
| Reading, inventory, recon                                | fanout, `meta/muse-ember-1.1`, effort `high`, pinned      | fanout, `codex/gpt-6.2-sol`, `medium` |
| Second opinion on one diff                               | Claude Code subagent, `claude-fable-5-2`, effort `xhigh`  | None                                  |
| Batch code review and QA | Claude Code subagent, `claude-opus-5-5`, effort `xhigh` | None; the orchestrator reviews instead |
| Design, layout, wording, Figma                           | The orchestrator, with the owner                          | Never a worker                        |
| The access path of #264 and the provider seam of #261    | The orchestrator                                          | A worker may draft tests only         |

### AgentRun, for implementation

Read `~/.agents/docs/25-agentrun.md` first. AgentRun is beta; when a command answers differently from that guide, trust the command.

- **Call it** through the `ar` function in that guide. Agents: `wa603dad543-w-gpt-6-2-sol`, then `wa603dad543-w-gpt-6-2-astra`.
- **Start a run:** `ar runs start <agent_id> --effort high --max-cost-usd 10 --body '{"input":{"content":"<brief>"}}' --wait --timeout 1800`. Effort `high` has a minimum cap of USD 10; the cap is a reservation and the bill is the real use.
- **Three runs at a time.** The cloud refuses a fourth. That leaves two of the five worker slots for fanout.
- **The sandbox reaches only** GitHub and the package registries. A run cannot call the live site, a database or an AI provider. Tests that need `TEST_DATABASE_URL` do not run there; the orchestrator runs them.
- **Getting the code in and out.** The repository is public, so the brief tells the run to clone it at a named commit. GitHub is not connected for push, so the run returns its work as one `git diff` in the final answer, and the orchestrator applies it.
- **Prove the route once before relying on it.** The first run of the pass is a smoke run on a small real chunk. Pass rule, written before it runs: the returned diff applies cleanly with `git apply --check`, and `bun run check` passes on it. If it fails, tell the owner and fall back to fanout `codex/gpt-6.2-sol` until the owner decides.
- **Escalate, do not retry blind.** A failed review goes back to the same run with `ar runs message <run_id>` once. A second failure goes to `gpt-6.2-astra` with a brief that names the defect.
- **Record the cost.** `ar runs usage <run_id>` after each run, written on the issue. AgentRun is outside the fanout ledger, so this is the only record.

### fanout, for reading

Follow the `fanout` skill: write the brief, `fanout pick`, then `fanout run --expect`. Tell the owner every `FALLBACK` and `COST` line, then `fanout ack`.

- **Muse Ember stops early on long reviews.** One of five jobs on 10 December ended on a progress line. Give it one question set per brief, pin it with `--pin`, and on an empty report rerun on `codex/gpt-6.2-sol`.

### Batch review and QA

One fresh Claude Code subagent reviews each batch, on `claude-opus-5-5` at effort `xhigh`. It runs inside the orchestrator's session on the Claude subscription, so it has no credit bill, but it does spend the session's usage limit. Fence it the same way:

- **One review per batch,** never one per pull request. A batch is a `revamp` merge to `main`, or a day's Track B and C merges together.
- **Scope it.** Give it the batch's diff, the tickets in the batch and their acceptance criteria. Do not ask for a review of the repository.
- **Start it fresh.** A new subagent, not a fork of the orchestrator, and not the subagent that gave a second opinion on the same tickets. Give it the diff and the criteria, never your conclusion.
- **Run one at a time.** If it has not reported after 40 minutes, stop it, take what it found, and finish the review yourself. Do not start it again on the same batch.
- **What it checks:** each ticket's acceptance criteria against the diff, the rules in `REVIEW.md`, the built pages against their Figma frames as Figma Is The Source sets out, and a QA pass list the orchestrator then runs in the browser. Its report is input. The orchestrator verifies every finding before acting on it.

OMP is not used in this pass: its credit balance does not cover it.

### Second opinion

Tickets marked Second Opinion in the track files get one read by a fresh Claude Code subagent on `claude-fable-5-2` at `xhigh`, before the pull request opens. Give it the diff and the acceptance criteria, not your conclusion. It runs inside the orchestrator's session and does not count against the five worker slots.

## Worker Brief Template

A brief is a work order. Keep it to one chunk.

```text
# <ticket number and chunk name>

## Start here
Clone https://github.com/TolongLabs/Mortar at commit <sha> on branch <branch>.

## What to build
<the change, in 3 to 8 sentences, from the ticket's brief>

## Files you may change, and nothing else
<exact paths>

## Read first
<area rule file, the files named in the ticket's Start At. For UI, the frame bundle from Figma Is The Source: the frame's node ID, its screenshot as a PNG file in the workspace, its trimmed design context, its Implementation Note text and the DESIGN.md sections that apply>

## Must stay true
<the ticket's Must Not Change list>
- No em dash and no emoji, in code, comments or text the app shows.
- Synthetic data only: IC as 000000-00-XXXX, phone as +60 00-000 XXXX.
- Do not add a dependency. Do not add a suppression, skip a test or delete an assertion.

## Tests
<the tests to add or change, by file>

## Finish
Run `bun install --frozen-lockfile`, then `bun run check` and the tests you touched.
Return one `git diff` against the start commit as your final answer, then five lines:
what you changed, what you did not finish, which checks you ran, which failed, what you are unsure of.
Do not push. Do not open a pull request.
```

## Demo Facts

Use these; do not rediscover them.

| Fact                 | Value                                                                                                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live site            | `https://mortar-d18f.onrender.com`, Render service `mortar-server`, deploys `main` after CI passes                                                                                   |
| Deploy skip          | A merge that touches only `docs/**` or `**/*.md` does not deploy                                                                                                                      |
| Demo clock           | `REFERENCE_DATE` is `2026-09-18` in `packages/core/src/sim/constants.ts`; 39 files read it                                                                                           |
| Demo data            | 148 synthetic bookings on Aster Heights, 936 units, three blocks                                                                                                                      |
| Profiles             | `sales-nurul-aina`, `sales-farah-izzati`, `loan-tan-mei-ling`, `legal-admin`, `manager` (`DEMO_PROFILES` in `packages/core/src/profiles.ts`)                                          |
| Sign in from a script | `POST /api/session` with `{"profileId":"<id>"}`, then set `localStorage['mortar.profile']`                                                                                           |
| Story booking, Sales | BK-9001, unit A-12-03, Raymond Tan Wei Hong: Apex Bank has not decided after 10 working days                                                                                           |
| Story booking, Legal | BK-9006, unit A-23A-02, Chen Jia Hao: loan approved, no SPA appointment. A review said its solicitor message names 25 September; confirm in `packages/core/src/fixtures/stories.ts` |
| Reset                | As Manager: Settings, Delete Demo Data, then Add Demo Data. Delete first; Add does nothing when demo rows exist                                                                       |
| Protect the data     | `MORTAR_DEMO_RESET=off` on Render turns the demo data actions off. Changing it restarts the service                                                                                   |
| AI keys              | `GEMINI_API_KEY`, `TYPESAFE_API_KEY`, `JEV_PROXY_URL` on the server only. Without a key Jev serves cached answers and Ask Mortar AI returns 503 with a fallback                       |
| Local run            | `bun run dev` (server on 8787, Vite on 5173); `bun run db:reset` loads demo data                                                                                                      |
| CI                   | One required check, `Lint, typecheck, unit tests, build`, about 4 minutes                                                                                                             |

## Known Traps

- **The pull request header check** rates a file under `.claude/` as Medium risk and then requires the How To Revert row.
- **The floor guard** fails a pull request that deletes a test, removes assertions or adds a suppression. When a test must go with dead code, stop and ask the owner for the `Floor-Guard-Allow` trailer.
- **`AppNav.test.tsx`** asserts that the simulated-data badge is absent. That stays true: #259 removes the wording everywhere else too.
- **`leakage()`** in `packages/core/src/sim/leakage.ts` counts any booking with more than one application and a rejection as a retry, which includes parallel applications. `forecastInsights()` requires a later confirmed submission to a different bank. #256 uses the second.
- **`LostReport.tsx`** tells the Manager that no recoverable units are forecast. #256 rewrites that sentence; leaving it beside the new scenario contradicts the page.
- **`scripts/demo/walk.mjs`** seeds `mortar.persona`; the app reads `mortar.profile`.
- **Any visitor can pick Manager** on the live site. Nothing that takes an address, a file path or a token may be settable from a screen.
- **The 3D Building view** pauses for about two seconds on the first walk into a unit (#209). Visit the demo unit once before a rehearsal.
- **Three suites time out** when the whole frontend test run is under load and pass alone. Rerun before treating that as a failure, and say so in the report.
- **`bun.lock` conflicts** when two branches add a dependency. One dependency change in flight at a time, owned by orchestrator B.

## Done

The pass is done when all of these hold:

1.  #253 to #256, #259, #266, #267, #268, #269 and #272 are closed, each by a merged pull request.
1.  The smoke path passes against the live site on the commit that will be presented.
1.  Three timed full runs and one question drill are recorded on #269 and #272.
1.  No pull request from this pass is open, and `revamp` is level with `main`.
1.  Every dropped ticket carries a comment that says it was dropped and why, and is moved to the After Presentation milestone.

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

## Tracks

Each track has its own file with a brief per ticket: where to start, what to build, what must not change, how to verify, and who builds it.

| Track                 | File                                  | Tickets                |
| --------------------- | ------------------------------------- | ---------------------- |
| A, frontend revamp    | `.claude/specs/finals-track-a.md`     | #252 to #260, #262     |
| B, AI and connectors  | `.claude/specs/finals-track-b.md`     | #261, #263, #264, #265 |
| C, demo and pitch     | `.claude/specs/finals-track-c.md`     | #266 to #269, #272     |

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
