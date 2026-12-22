# The Agent Moves Into Mortar

Move the WhatsApp agent from its private repository into this one, under `agent/`, and let its host update itself from `main`. One public repository gives the agent free CI and a protected `main`. A teammate who does not code can then change how the bot talks from the GitHub website, and see it live within 20 minutes of the merge.

This is a subspec of [Second Interview Refinement Pass](second-interview-refinement.md), for #785 under #656. Its build rules, workers and merge rules apply. Where the two differ on the agent's home, this file wins.

Contents:

1.  [Goal And Pass Rule](#goal-and-pass-rule)
1.  [Decisions Already Made](#decisions-already-made)
1.  [Before The Night](#before-the-night)
1.  [Steps](#steps)
1.  [The Agent Check](#the-agent-check)
1.  [The Updater](#the-updater)
1.  [Editing Without Code](#editing-without-code)
1.  [Overnight Rules](#overnight-rules)
1.  [Risks And Rollback](#risks-and-rollback)
1.  [Must Not Change](#must-not-change)
1.  [Out Of Scope](#out-of-scope)

## Goal And Pass Rule

The move is done when all of these hold.

1.  `agent/` on `main` equals the private repository's `main` except for the files S2 lists, by a manifest of hashes, and its full test suite passes in this repository's CI.
1.  A wording change to one file in `agent/prompts/`, merged to `main`, runs on the host within 20 minutes of the merge, with nobody touching the host. The proof is the commit in the image tag and the hash of the prompt file inside both running children.
1.  Three planted failures each leave the previous version running, on a test copy of the host setup and never on the live groups: a commit whose agent tests fail; that same commit followed by one that does not touch `agent/`; and a commit that passes its tests and starts unhealthy.
1.  A merge that touches only `agent/` leaves the commit in the live site's `/api/health` as it was. A merge that does not touch `agent/` leaves the children's start times as they were.
1.  The bridge has the same process and start time before and after the whole move, and its health still answers `connected`.

## Decisions Already Made

- **One public repository.** The owner decided this, because it is easier for a teammate who does not code. It replaces "its own private repository" and "nothing from AIRA is copied into this repository" in the main spec.
- **One snapshot, without history.** The old history stays in the private repository, which stays as it is until after the interview.
- **Copy almost everything, trim later.** The suite and the image read files all over the old repository, so only the files that S2 lists stay behind. Taking unused code out waits until after the interview.
- **`agent/` is its own package.** It keeps its own `package.json`, lockfiles, TypeScript, Vitest, Prettier settings and Biome. It is not a Bun workspace: the two projects need different major versions of TypeScript, Vitest and `parse5`.
- **The host pulls; GitHub never runs code on it.** A runner on a public repository can be made to run a stranger's pull request.
- **A pause of under a minute is allowed while the bot restarts.** The bridge holds new messages, and the gateway reads them when it is back. The bridge itself never restarts.
- **No behaviour change.** Wording and features wait for their own pull requests.
- **Inside `agent/`, two house rules do not apply:** the Names rule and the ban on em dashes and emoji. The code carries the reference project's name in about 190 files, and its tests hold emoji on purpose. New text in `agent/README.md`, `agent/prompts/` and pull requests follows both.

## Before The Night

The owner does one thing, about 2 minutes: in Render, open the service's settings and add `agent/**` to the ignored paths of the build filter. **S2 does not merge until this is done,** because the import would otherwise redeploy the live site.

In the morning, the owner adds the `Agent` check to the required checks of `main`. The updater does not depend on it.

## Steps

Each step after S0 is one pull request, and `main` works after each one.

| Step | What | Waits for |
| ---- | ---- | --------- |
| S0   | Safety scan, no pull request | Nothing |
| S1   | Make room: root tools, header check, `Agent` workflow | Nothing |
| S2   | The snapshot | S0, S1, the owner's Render setting |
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
- **Three lanes,** picked by what changed. _Nothing of the agent:_ report success. _Only the files a teammate edits:_ the prompt, persona, scope, guard and gateway tests and the image, in about 10 minutes. _Anything else:_ the old CI's typecheck, lint, format, full suite, dashboard browser tests, Python tests and an amd64 image that starts.
- **One final job, `Agent`,** always runs. It succeeds only when the jobs of the picked lane succeeded, or when the detector succeeded and found nothing. A cancelled or skipped job is a failure.
- Render waits for every check on `main`, so a flaky agent test would hold the site back. Raise the tests' time limits for shared runners.

## The Updater

A user timer of the agent's own Linux user runs one script each minute. The repository is public, so the host holds no GitHub credential.

1.  Take a lock. Stop when the file `HOLD` exists, or when less than 10 GB of disk is free.
1.  Read `main` with `git ls-remote`. When it moved, fetch it and find the last commit that touched `agent/`. Stop when that commit runs already or was refused.
1.  **Ask GitHub about that commit,** not about the tip of `main`. Continue only when the newest run of `agent.yml` for it, from a push to `main`, succeeded. A missing, running or cancelled run, or a rate limit, means wait. A failed run means refuse.
1.  Refuse a commit that changes the config schemas, the token map's format or the database migrations, and say so in the log. A person installs that one by hand, because going back over it could give one person's name to another.
1.  Build the image, tagged with the commit, and take the gateway's files out of it into a release folder of its own.
1.  Before the switch, parse the live config, the group config and a copy of the token map with the new code. Start both scopes on spare ports with empty volumes and stubs, and check that each offers its own tools and holds the new prompt.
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
1.  To undo, press Revert on the merged pull request, then merge that.
1.  What no wording can change: which bookings a group sees, and the checks on facts. Which fixed lines a test pins.

## Overnight Rules

- `r2-agent` orchestrates and decides. Workers are those in [How We Build It](second-interview-refinement.md#how-we-build-it), with the same roles and fallbacks.
- The scan, the updater's review and every command on the host stay with the orchestrator. A worker never gets the host, an env file, the bridge's log or the group config.
- **Stop, and leave the running bot alone,** when S0 finds something unexplained; the suite does not pass in this repository's CI after three attempts; a planted failure is not undone; the bridge's unit is tied to the gateway; or the bridge is not `connected`. Never start or pair the bridge.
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

## Out Of Scope

- The dashboard as a setup tool (linking the number, members, toggles) and an onboarding command. They need their own spec and are built after the move.
- Taking the unused chatbot core apart, renaming its internals, or sharing code between `agent/` and `packages/`.
- New bot features, archiving the private repository, and moving the bot off the owner's machine.
