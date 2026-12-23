# The Agent Moves Into Mortar

Move the WhatsApp agent from its private repository into this one, under `agent/`, and let its host update itself from `main`. One public repository gives the agent free CI and a protected `main`. A teammate who does not code can then change how the bot talks from the GitHub website, and see it live within 20 minutes of the merge.

Then make its dashboard the place where the owner sets it up: the phone, the members, the settings and the voice. One command installs the whole agent on an empty machine.

This is a subspec of [Second Interview Refinement Pass](second-interview-refinement.md), for #785 under #656. Its build rules, workers and merge rules apply. Where the two differ on the agent's home, this file wins.

Contents:

1.  [Goal And Pass Rule](#goal-and-pass-rule)
1.  [Decisions Already Made](#decisions-already-made)
1.  [Before The Night](#before-the-night)
1.  [Steps](#steps)
1.  [The Agent Check](#the-agent-check)
1.  [The Updater](#the-updater)
1.  [Editing Without Code](#editing-without-code)
1.  [The Dashboard And Setup](#the-dashboard-and-setup)
1.  [Overnight Rules](#overnight-rules)
1.  [Risks And Rollback](#risks-and-rollback)
1.  [Must Not Change](#must-not-change)
1.  [Out Of Scope](#out-of-scope)

## Goal And Pass Rule

The move, S0 to S5, is done when all of these hold. The dashboard has [its own pass rule](#its-pass-rule).

1.  `agent/` on `main` equals the private repository's `main` except for the files S2 lists, by a manifest of hashes, and its full test suite passes in this repository's CI.
1.  A wording change to one file in `agent/prompts/`, merged to `main`, runs on the host within 20 minutes of the merge, with nobody touching the host. The proof is the commit in the image tag and the hash of the prompt file inside both running children.
1.  Four planted failures each leave the previous version running, on a test copy of the host setup and never on the live groups: a commit whose agent tests fail; that same commit followed by one that does not touch `agent/`; that same commit followed by a wording edit; and a commit that passes its tests and starts unhealthy.
1.  A merge that touches only `agent/` leaves the commit in the live site's `/api/health` as it was. A merge that does not touch `agent/` leaves the children's start times as they were.
1.  The bridge has the same process and start time before and after the whole move, and its health still answers `connected`.

## Decisions Already Made

- **One public repository.** The owner decided this, because it is easier for a teammate who does not code. It replaces "its own private repository" and "nothing from AIRA is copied into this repository" in the main spec.
- **One snapshot, without history.** The old history stays in the private repository, which stays as it is until after the interview.
- **Copy almost everything, trim later.** The suite and the image read files all over the old repository, so only the files that S2 lists stay behind. Taking unused code out waits until after the interview.
- **`agent/` is its own package.** It keeps its own `package.json`, lockfiles, TypeScript, Vitest, Prettier settings and Biome. It is not a Bun workspace: the two projects need different major versions of TypeScript, Vitest and `parse5`.
- **The host pulls; GitHub never runs code on it.** A runner on a public repository can be made to run a stranger's pull request.
- **A pause of under a minute is allowed while the bot restarts.** The bridge holds new messages, and the gateway reads them when it is back. The bridge itself never restarts.
- **No behaviour change in S0 to S5.** Wording and features wait for their own pull requests.
- **Inside `agent/`, two house rules do not apply:** the Names rule and the ban on em dashes and emoji. The code carries the reference project's name in about 190 files, and its tests hold emoji on purpose. New text in `agent/README.md`, `agent/prompts/` and pull requests follows both.

## Before The Night

Render's build filter ignores `agent/**`, so the import does not redeploy the live site. S2 checks that this is still so before it merges.

In the morning, the owner adds the `Agent` check to the required checks of `main`. The updater does not depend on it.

## Steps

Each step after S0 is one pull request, and `main` works after each one.

| Step | What | Waits for |
| ---- | ---- | --------- |
| S0   | Safety scan, no pull request | Nothing |
| S1   | Make room: root tools, header check, `Agent` workflow | Nothing |
| S2   | The snapshot | S0, S1 |
| S3   | The updater, proved on a test copy | S1; merges after S2 |
| S4   | The page for a teammate | S2 |
| S5   | The switch on the live host | S2, S3 |

### S0, Safety Scan

Run gitleaks over the exact files that will be copied. Then search them for phone numbers, WhatsApp and group ids, emails, IC-like numbers, names of people, host paths, host names and private links, and look at each image.

Known and fine: made-up ids of zeros and 1234 runs, the organisation's licence contact, the host user's folder in examples, and one link to the private repository, which S2 removes. The result goes on the issue as counts, never as values. **Any other hit stops the move.**

### S1, Make Room

1.  The root ESLint, Prettier, lint-staged, `house-style`, `floor-guard`, `graphify` and dependency audit skip `agent/`. Gitleaks and commitlint do not. List the exemption in `docs/agents/skills.md` and `docs/agents/invariants.md`.
1.  `agent` goes in `.dockerignore`, and `agent/**` in the ignored paths of `render.yaml`. Commits that touch only `agent/` do not count towards Mortar's own release.
1.  `scripts/pr-header.ts` exempts a pull request that changes only [the files a teammate edits](#editing-without-code), with tests for a mixed change, a rename and a revert. `.github/CONTRIBUTING.md` says that such a change needs no issue and no code review run.
1.  Add the [Agent check](#the-agent-check). With no `agent/` yet, it reports success.

### S2, The Snapshot

1.  Copy every tracked file of the private `main`, except `.agents/`, `.claude/`, `.github/`, `.husky/`, `graphify-out/` and the release tooling's files. Keep the licence and the third-party notices.
1.  Change only what the new place needs: the `prepare` script, paths to workflows in the tests, the link to the private repository, and Prettier's ignore list, which gains the files a teammate edits. Remove no test. List each changed file in the pull request.
1.  Add a decision record: the agent lives here, and its host pulls.
1.  The merge review reads the changed files and everything outside `agent/`, and checks the manifest of hashes. `REVIEW.md`'s rule on needless code is waived inside `agent/` for this pull request.

### S3, The Updater

Build [the updater](#the-updater) and prove pass rule 3 on a test copy: another Compose project, other ports, empty volumes, a fake bridge, a stub of Mortar and made-up config.

### S4, The Page For A Teammate

Write [Editing Without Code](#editing-without-code) as the first section of `agent/README.md`. A tester follows it on the GitHub website and never opens a terminal.

### S5, The Switch

1.  Write the host's real layout, units and paths to a file on the host, not in this repository.
1.  Read `PartOf`, `BindsTo`, `Requires` and `Restart` of the bridge's unit. **Stop if it is tied to the gateway or restarts by itself.**
1.  Build the image from `main` and compare its `dist/` with the installed one by hash. A difference stops the switch. Record that commit as the running one.
1.  Install the updater and start its timer. Prove pass rules 2, 4 and 5.

## The Agent Check

- **Its own workflow,** `.github/workflows/agent.yml`, on pull requests and on pushes to `main`, with no path filter: a filtered workflow would leave a required check waiting for ever. Its concurrency group holds the commit, so a later merge never cancels the run of an earlier one.
- **Three lanes,** picked by what changed. _Nothing of the agent:_ report success. _Only the files a teammate edits,_ and on `main` only when the agent commit before it passed: the prompt, persona, scope, guard and gateway tests and the image, in about 10 minutes. _Anything else:_ the old CI's typecheck, lint, format, full suite, dashboard browser tests, Python tests and an amd64 image that starts.
- **One final job, `Agent`,** always runs. It succeeds only when the jobs of the picked lane succeeded, or when the detector succeeded and found nothing. A cancelled or skipped job is a failure.
- Render waits for every check on `main`, so a flaky agent test would hold the site back. Raise the tests' time limits for shared runners.

## The Updater

A user timer of the agent's own Linux user runs one script each minute. The repository is public, so the host holds no GitHub credential.

1.  Take a lock. Stop when the file `HOLD` exists, or when less than 10 GB of disk is free.
1.  Read `main` with `git ls-remote`. When it moved, fetch it and find the last commit that touched `agent/`. Stop when that commit runs already or was refused.
1.  **Ask GitHub about that commit,** not about the tip of `main`. Continue only when the newest run of `agent.yml` for it, from a push to `main`, succeeded. A missing, running or cancelled run, or a rate limit, means wait. A failed run means refuse.
1.  Refuse a commit that changes the config schemas, the token map's format or the database migrations, and say so in the log. A person installs that one by hand, because going back over it could give one person's name to another.
1.  Build the image, tagged with the commit, and take the gateway's files out of it into a release folder of its own.
1.  Before the switch, parse the live config, the group config, the live saved card if there is one, and a copy of the token map with the new code. Start both scopes on spare ports with empty volumes and stubs, and check that each offers its own tools and holds the new prompt.
1.  Read `HOLD` and `main` again. Then stop the gateway, start the children on the new image, wait for their health, point the gateway at the new release and start it. It is healthy when it reports both groups ready, and the dashboard shows the bridge and both children active.
1.  On a failure after the switch began, start the previous image and release and check their health. Mark the commit refused. **Never restore the token map or a memory volume:** the current ones are the right ones for both versions.
1.  Keep the last three releases and images, and remove only what the updater itself made. Write one line for each attempt to a log.

- **The bridge is never touched.** When its wrapper script changes, the updater logs it and leaves the running one.
- **The script does not update itself.** A person replaces the installed copy, so a merge cannot rewrite its own gate.
- **`HOLD`** is set before each rehearsal and from the evening before the interview until it is over.

## Editing Without Code

The files a teammate edits are `agent/prompts/mortar.md`, `agent/prompts/mortar-external.md`, `agent/prompts/mortar-internal.md` and the files of `agent/characters/mortar/`. The page says, in plain words and with links:

1.  Which file changes what: both groups, the buyer's group, the staff group, the tone, the fixed sentences.
1.  Press the pencil, edit, choose "Propose changes", create the pull request, wait for the green tick, press merge.
1.  Ask the bot in the staff group. If nothing changed after 30 minutes, tell the owner.
1.  When the dashboard says "Edited here", an edit of the card on GitHub does not show until the owner presses **Back To Default**.
1.  To undo, press Revert on the merged pull request, then merge that.
1.  What no wording can change: which bookings a group sees, and the checks on facts. Which fixed lines a test pins.

## The Dashboard And Setup

The second half of this subspec, built after S5. The owner sets up and runs the whole WhatsApp agent from its dashboard, and one command installs it on an empty machine.

It looks and behaves like AIRA's dashboard: the same layout, components, words and motion, from the `site/` that S2 brings in and its `DESIGN.md`. Only the pages below change. This replaces the "Hide" column of [W11](second-interview-refinement.md#w11-the-agent-dashboard-718) for Characters.

### Its Pass Rule

1.  On an empty Linux machine with only Git and Docker, one command ends with four healthy services and a sign-in link, and the dashboard takes the owner from there to a first answer in a group. The proof uses a stand-in for WhatsApp and a stub of Mortar.
1.  A member added, renamed, given another role or removed on the dashboard counts from the next message. The bridge's process and start time do not change.
1.  Every setting the owner changed is the same after a restart and after an update. A request to change a locked setting is refused, and nothing is stored.
1.  A card edited on GitHub reaches both groups by itself. A card saved on the dashboard wins until the owner presses **Back To Default**, and an update never changes or removes it.
1.  After a refusal, five drops in a row, or a QR code that ran out, the bridge makes no further attempt until a person presses **Try Again**. The stop is written to the session volume before the bridge reports it, and holds through a restart of the container and of the machine. With no session, it opens no connection until the owner presses **Link**.
1.  No key, QR code, full phone number or WhatsApp id appears in a log, an error or a command's output. A key is never sent back to the browser. The one exception is the sign-in link, printed only to a terminal. It holds a code that works once, for 10 minutes.

### What Each Page Does

| Page            | The owner can                                                                                                       | Where it is kept                          | Counts from                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------- |
| **Phone** (new) | See the link's state, link the bot's number by QR code, stop, try again after a refusal                             | The bridge's session volume               | At once                      |
| **Chats**       | Pick a found group for each scope, add and remove members, set each one's role, name and form of address, mute      | The gateway's config volume               | The next message             |
| **Chats**       | Set reply length, effort, memory, recent chat, language and commands, for each group                                | Each child's own settings                 | The next message             |
| **Characters**  | Edit the bot's card in AIRA's studio, see which card is in use, go back to the default                              | Each child's volume                       | The next message             |
| **System**      | See health, versions and which keys are present                                                                     | Read only                                 |                              |

### Decisions

- **Chats lists the bookings each group may see,** read only, so the owner can prepare a demo from it: the one booking of the buyer's group, and every booking of the staff profile. Each row has the booking ID, unit and stage, and no name. The missing papers of one booking load when it is opened, and a filter picks a stage: Mortar lists 12 bookings at a time and allows a key 8 calls a minute, which the bot needs for its answers. The child asks Mortar with its own key, so the list is what the bot can really read. The gateway still holds no key that reads Mortar.
- **One card for both groups.** The default is `agent/characters/mortar/` in this repository. Nothing copies it at the first start, because a stored copy always wins and GitHub edits would then never show. D2 adds two operations to the studio: copy the default under the same id, and remove the copy. The first save makes the copy, which records the default's revision. The gateway writes one child, then the other, and undoes the first on a failure. At its start it compares both; if they differ, the page says so and offers Save Again or Back To Default. A saved card that no longer loads falls back to the default, and the page says so.
- **The page always says which card is in use:** "Default, from GitHub" or "Edited here". While an edited card is in use and the default has changed since, it says so. **Back To Default** removes the copy, after a confirmation.
- **What each group may do stays in `agent/prompts/`,** which the dashboard shows but does not edit. The card is the voice only. The studio hides private instructions and fixed lines, and the server refuses changes to them: one card serves the buyer's group too.
- **No live try-out of a card at first.** The core's preview runs without the guard. The page shows the assembled prompt, as AIRA's does.
- **Members are picked, not typed.** The page lists who is in the group, by the last 4 digits and by the name WhatsApp shows once they have written. A real name is required, because it is what masking hides. The page refuses to save a list that does not match the group, or says that the bot will stay silent until it does.
- **Each member gets a fixed key** in the config. Today the model's sender id is the position in the list, so removing one member would give the next one their history. Former names stay on a hidden masking list for that group until its memory is cleared.
- **Changing a scope's group** shows its members, asks for confirmation and mutes the scope. It clears the child's memory and then the old tokens before the new group is saved. If the clearing fails, nothing changes. A group with a buyer, banker or solicitor in either list cannot be the staff group.
- **The bridge reads its allowed senders from a file** that the gateway writes from the member list, and reads it again when it changes. Today it reads them once, at its start. It also lists the bot's groups. For an unknown sender in a chosen group, it passes on only the id and the display name, never the words or files.
- **Settings are split in code.** Open to the owner: `replyLength`, effort, `features.memory`, `features.context`, `context.maxMessages`, `language`, `tools.maxPerMessage` up to 3, and each command's switch. Effort is Auto, Light, Normal or Deep, and a turn still ends within the gateway's 20 seconds. Defaults are written only where the owner has set nothing. Locked settings are written at every start.
- **Locked, and shown as locked:** the tools of each scope, the booking or staff profile a group is tied to, the checks on facts, masking, and every feature of the core that a business assistant does not use. Tying a group to another booking needs a new key on Mortar's side, so setup does it.
- **Keys are entered in setup,** at a hidden prompt. The dashboard says "Present" or "Missing" and nothing more.
- **The bridge's code moves into `agent/bridge/`** from its pinned commit, with its MIT licence and notice. It gains a state (`not_linked`, `waiting_for_scan`, `connected`, `disconnected`, `refused`), the QR code as data, the allowed senders file, and logs without numbers. How it presents itself to WhatsApp does not change.
- **A QR code is a password.** It passes only through the dashboard's signed-in route, is never cached or logged, and is gone after a scan or when it runs out. One linking attempt runs at a time, and only after the owner presses the button.
- **No built image is published.** The bridge's WhatsApp library brings in `libsignal`, which is GPL-3.0. Each machine builds its own images from source. Whoever wants to hand out an image gets advice first.
- **Every write** needs the owner's credential, the right origin and the revision that the page last read, and leaves one audit line without values. A stale page is told to reload.

### One Compose File

Four services, `bridge`, `gateway`, `external` and `internal`, from `agent/deploy/`, so Docker with Compose is the only thing a machine needs besides Git.

- A fifth container, `net`, does nothing but hold the network that the bridge and the gateway share, so a bridge that crashes comes back without cutting the gateway off. The bridge still listens on its own loopback only. The dashboard is published on the machine's `127.0.0.1` and nowhere else.
- Each child has its own network with the gateway and no published port. The dashboard credential stays in the gateway, each child has a different key of its own, and the dashboard refuses connections from both child networks. A child's owner API accepts its own service name as `Host`, and nothing else new. A test runs from inside each child and fails to reach the other child, the bridge and the dashboard.
- The bridge has its own image tag, which changes only by hand, and an update never recreates it.
- The bridge and the gateway run as the same user and share one media volume at the same path. The session, the state and each child's memory have volumes of their own.
- The gateway starts without a finished group config, and then serves only the dashboard. It answers no group until both groups are complete.
- The bridge container starts with the machine again. A stop that was written down still holds.

### The Setup Command

`agent/setup.sh` for Linux and macOS is thin, and `agent/setup.ps1` for Windows follows it. They check Docker, build the images and run the questions in a container that has the config folder and nothing else, never Docker's socket. AIRA's command is Python for Linux only and refuses the rootless Docker our host uses, so its behaviour is kept, not its code.

| Command   | What it does                                                                                                                                                                                          |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setup`   | Checks the machine, asks for Mortar's address, the model key, the judge key (without it, Auto effort is Normal and no notes are kept), the booking and the staff profile, makes the other keys, starts the services and prints the sign-in link. Running it again changes nothing that works |
| `doctor`  | Checks Docker, disk, ports, services, keys present, Mortar's answer to each key, the model's answer, the phone's state and the groups. Each failure says what to do. It changes nothing                  |
| `login`   | Prints the sign-in link, and the SSH tunnel for a remote machine. `--new` replaces the credential everywhere it is used                                                                               |
| `update`  | Installs the tested commit of `main` once, with the same gate and way back as [the updater](#the-updater)                                                                                             |
| `backup`, `restore` | Copies the config, session, state and both memories to one owner-only folder. Restore refuses to run over a live install, and asks for confirmation that the old machine's bridge is stopped                                                                     |

Mortar's side needs its six variables. Setup writes them to an owner-only file for the person to copy into Mortar's host, and `doctor` says when they work. **Still by hand on a new machine:** those variables, the model key, making the two groups on a phone, and the scan.

### Dashboard Steps

One pull request each, in this order. D3 to D6 collect on the branch `agent-setup`, because the updater refuses a change to the config's format and would then block every later edit, wording included.

| Step | What | Where | Waits for |
| ---- | ---- | ----- | --------- |
| D1 | Settings split into open and locked, a new effort setting, controls and the list of bookings on Chats | `main` | S5 |
| D2 | The card: default, edited copy, Back To Default, the studio page | `main` | D1 |
| D3 | The bridge in `agent/bridge/`: states, allowed senders file, group list, written stop, the Phone page | `agent-setup` | D2 |
| D4 | Groups, members, roles and names on Chats, with fixed member keys | `agent-setup` | D3 |
| D5 | The Compose file, the not-set-up-yet mode, `setup.sh`, `doctor` and `login`, and the empty-machine proof in CI | `agent-setup` | D4 |
| D6 | `setup.ps1`, `update`, `backup` and `restore`, and `agent/README.md` | `agent-setup` | D5 |
| D7 | The live host moves to the new bridge and Compose file | `main` | D6 |

- **Tests plant the failure:** a locked key in a request, a stale revision, a save that fails in the second child, a removed member's history, a stranger in the group, a refused login followed by a restart, a QR code in a log.
- **macOS and Windows** count as supported only after `setup` and `doctor` have run on a real one. Until then the README says "not tested".

### On The Live Host

The owner has said not to wait for them here.

- **D1 and D2 merge under `HOLD`.** Test workers try both on a test copy, in a browser, against a stub of Mortar. `r2-agent` removes `HOLD` when every check passes, and sets it again when one does not.
- **D7 needs no person, because it needs no new scan.** It copies the session first, merges `agent-setup`, and makes one reconnect with the saved login. Before that, D3 to D6 have passed on a test copy with a stand-in for WhatsApp.
- **If that one reconnect is refused, everything stops** and nobody retries or links again. The owner is told at once, because the bot is then offline until they decide.
- D7 is done by the evening of 26 December, or waits until after the interview.
- D7 replaces the updater with one that switches only the gateway and the children.

## Overnight Rules

- `r2-agent` orchestrates and decides. Workers are those in [How We Build It](second-interview-refinement.md#how-we-build-it), with the same roles and fallbacks.
- The scan, the updater's review and every command on the host stay with the orchestrator. A worker never gets the host, an env file, the bridge's log or the group config.
- **Stop, and leave the running bot alone,** when S0 finds something unexplained; the suite does not pass in this repository's CI after three attempts; a planted failure is not undone; the bridge's unit is tied to the gateway; or the bridge is not `connected`. Never start or pair the bridge; D7's one reconnect is the only exception.
- To check the bridge, read its health and the unit's start time. Its log holds real numbers, so copy nothing out of it.
- Nothing is sent to a WhatsApp group during the night.
- By morning, one comment on the issue says what is merged, what runs on the host and what is left.

## Risks And Rollback

| Risk                                       | Guard                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Something private becomes public           | S0, a private snapshot until it passes, and gitleaks on each pull request. A public push cannot be undone |
| An agent change breaks the live site       | Separate package, lockfiles, image and ignored paths                                                    |
| A merge breaks the bot before the interview | The tested commit only, health checks, going back by itself, `HOLD`                                     |
| Bad code is merged on purpose              | Whatever is on `main` can read the bot's keys and the WhatsApp session. The owner accepts this            |
| The move is half done in the morning       | The installed version and the private repository stay as they are until S5 passes                        |

**Rollback:** set `HOLD`, start the previous release, and revert the snapshot's pull request.

## Must Not Change

- What each group may read, the reply check, masking, commands and reset.
- The site, its API and its database.
- The WhatsApp session, both memory volumes and the token map.
- The Compose project's name: another name starts with empty volumes.

D7 alone moves the session, and copies it first.

## Out Of Scope

- More than one group for each scope, more than one bot number, and choosing the model on the dashboard.
- Reaching the dashboard from outside the machine without an SSH tunnel.
- Taking the unused chatbot core apart, renaming its internals, or sharing code between `agent/` and `packages/`.
- New bot features, archiving the private repository, and moving the bot off the owner's machine.
