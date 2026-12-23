# Mortar Agent

A WhatsApp assistant for [Mortar](https://github.com/TolongLabs/Mortar), a booking tool for a property developer. It
answers in two groups, reads only what each group may see, and hands a buyer's papers to Mortar.

It is a prototype for a demo with made-up data. WhatsApp does not allow unofficial clients and may restrict the number,
so use a spare number and groups of people you know.

1. [Change How The Bot Talks](#change-how-the-bot-talks)
1. [How It Works](#how-it-works)
1. [What You Need](#what-you-need)
1. [Set It Up](#set-it-up)
1. [Create The Groups](#create-the-groups)
1. [Move To Another Machine](#move-to-another-machine)
1. [Run The Walk](#run-the-walk)
1. [Reset Between Walks](#reset-between-walks)
1. [Clean Up After The Demo](#clean-up-after-the-demo)
1. [Fix A Problem](#fix-a-problem)
1. [Develop](#develop)
1. [Licence](#licence)

## Change How The Bot Talks

You need a GitHub account that can edit this repository. You do not need a terminal.

| To change                               | Edit this file                                               |
| --------------------------------------- | ------------------------------------------------------------ |
| How it talks in both groups             | [`prompts/mortar.md`](prompts/mortar.md)                     |
| How it talks in the buyer's group       | [`prompts/mortar-external.md`](prompts/mortar-external.md)   |
| How it talks in the staff group         | [`prompts/mortar-internal.md`](prompts/mortar-internal.md)   |
| Its character                           | [`characters/mortar/card.yml`](characters/mortar/card.yml)   |
| Its tone                                | [`characters/mortar/moods.yml`](characters/mortar/moods.yml) |
| Its fixed sentences, such as for errors | [`characters/mortar/lines.yml`](characters/mortar/lines.yml) |

1. Open the file and press the pencil at the top right.
1. Change the words. In a `.yml` file, keep the word before each colon and the quotes as they are.
1. Press **Commit changes**, choose **Create a new branch**, then press **Propose changes**.
1. Press **Create pull request**. You can leave the description as it is.
1. Wait for the green ticks, about 10 minutes. A red cross means that nothing changes: ask the owner.
1. Press **Squash and merge**, then confirm.
1. About 20 minutes later, ask the bot something in the staff group. If nothing changed after 30 minutes, tell the owner.

**To undo a change,** open your merged pull request, press **Revert**, create the pull request and merge it the same way.

**What no wording can change:** which bookings a group may see, how names and numbers are hidden, and the check that a
reply matches Mortar. A reply that fails the check is not sent, whatever the prompt says.

## How It Works

| Part           | What it does                                                                                                |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Bridge         | Holds the WhatsApp session. It comes from Hermes Agent, and its code is in `bridge/`                        |
| Gateway        | Joins the bridge, Mortar and the children, hides names and numbers from the model, and serves the dashboard |
| External child | Answers the group of one booking, about its papers only                                                     |
| Internal child | Answers one staff member's group, about their own bookings                                                  |
| Mortar         | Holds every fact. The agent can read and send in papers, and can change no booking                          |

The first four run in Docker. Only the dashboard can be opened from outside, on `127.0.0.1:9980` of the same machine.
[Mortar Children](docs/trd/agent.md) is the full contract.

## What You Need

- A machine that stays on, with Git and Docker 28 or later with Compose 2.33 or later. Linux is tested. macOS and
  Windows are not.
- A Mortar server on HTTPS where you can set environment variables, with its demo data added.
- An Anthropic API key made for this agent only. A TypeSafe key is optional: without it, effort stays Normal and the bot
  keeps no notes.
- Three phones with WhatsApp: the spare number (the bot), one that plays the buyer, and one that plays the sales agent.

## Set It Up

On a machine that holds your own keys, use a separate Linux user with
[rootless Docker](https://docs.docker.com/engine/security/rootless/), and never add that user to the `docker` group.

1. Get the agent and start the setup. It takes about 10 minutes the first time:

   ```bash
   git clone https://github.com/TolongLabs/Mortar.git
   cd Mortar/agent
   ./setup.sh
   ```

1. Answer its questions. Keys stay hidden while you type. You can stop and run it again at any time: it changes no key and
   nothing that works.
1. Copy the six variables from `~/.mortar-agent/mortar-variables.txt` to your Mortar server, and restart it.
1. Open the sign-in link that the setup prints. It works once, for 10 minutes. `mortar-agent login` prints a new one.
1. On the **Phone** page, press **Link**. On the spare phone, open WhatsApp, **Linked devices**, **Link a device**, and scan
   the code.
1. On the spare phone, set the profile name to `Mortar Assistant (Automated)`.

The setup also installs the `mortar-agent` command. It works from any folder:

| Command               | What it does                                                              |
| --------------------- | ------------------------------------------------------------------------- |
| `mortar-agent open`   | Opens the dashboard, signed in. Over SSH it prints the link               |
| `mortar-agent login`  | Prints a new sign-in link                                                 |
| `mortar-agent status` | WhatsApp, the five parts, the version and updates                         |
| `mortar-agent doctor` | Checks every part and says what to do. It changes nothing                 |
| `mortar-agent logs`   | The last 40 log lines, with numbers hidden. `logs 100` prints more        |
| `mortar-agent reset`  | Clears both memories between two walks. Groups, members and settings stay |
| `mortar-agent hold`   | Stops automatic updates, such as before a demo                            |
| `mortar-agent resume` | Starts them again                                                         |

`./setup.sh` in this folder installs the agent, or repairs what is broken. It does not install automatic updates.
The [runbook](../docs/operations/agent-runbook.md) says how to add them, and what to do when the bot stops answering.

When the agent runs as its own Linux user, give your everyday user the command too. As the agent's user, run
`./setup.sh command > /tmp/mortar-agent`. As yourself, run `install -m 755 /tmp/mortar-agent ~/.local/bin/mortar-agent`.
It then goes through `sudo` for you.

**If WhatsApp refuses the login,** the bridge stops and does not try again by itself. Read the notice on the spare phone
before you press **Try Again**. Repeated tries can get the number banned.

## Create The Groups

Create both groups from a phone that is not the spare one, and add the bot to each.

| Group    | Members                                   |
| -------- | ----------------------------------------- |
| External | The buyer phone, the agent phone, the bot |
| Internal | The agent phone, the bot                  |

On the **Chats** page, choose each group and give every person a role, a real name and what the bot calls them. The bot
answers nobody until both groups are chosen, and posts nothing in a group that holds someone who is not on its list.

## Move To Another Machine

Set up the new machine as above and link the phone there. First log the old one out under **Linked devices** on the spare
phone: two machines must never use one session.

## Run The Walk

Run `mortar-agent hold` first, so no update lands during the walk. Start from fresh demo data in Mortar, signed in as Nurul Aina. The four PDFs are in Mortar's repository, in
`server/fixtures/whatsapp/`. Put them on the buyer phone first. To mention the bot, type `@` and pick it from the list,
or reply to one of its messages.

The targets are 20 seconds for a mention, and 45 seconds after the last file for papers. A slow network can take longer.

**External group.** Keep `/bookings/BK-9009/flow` open in Mortar.

| Step | Who does what                                                                               | What you see                                               |
| ---- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1    | The agent mentions the bot: "What papers are still needed?"                                 | Payslip, EPF Statement, Employment Letter and Tax Form     |
| 2    | The buyer selects the payslip, EPF statement and employment letter, and sends them together | One answer: got all 3, still needed: Tax Form              |
| 3    | Nobody does anything                                                                        | Mortar goes from 4 papers missing to 1, with no reload     |
| 4    | The buyer writes "Is the monthly too high for me?", no mention                              | The bot stays silent. The agent answers                    |
| 5    | You open the booking in Mortar                                                              | The message, with Mortar AI's reading waiting for a person |
| 6    | The buyer mentions the bot: "Show me Ali's booking"                                         | The bot can only help with this booking's papers           |
| 7    | The buyer sends the tax form                                                                | One answer: that is all 6 papers                           |
| 8    | You click **Submit To Banks** in Mortar                                                     | The bank email with 6 papers. Stop before you send it      |

**Internal group.**

| Step | Who does what                                                    | What you see                                            |
| ---- | ---------------------------------------------------------------- | ------------------------------------------------------- |
| 1    | The agent mentions the bot: "What needs me today?"               | Nurul Aina's own queue                                  |
| 2    | The agent mentions the bot and asks about another desk's booking | The bot cannot see that booking                         |
| 3    | The agent sends `/forget`, then `/forget confirm`                | The bot asks to confirm, then clears this chat's memory |
| 4    | You open Chats in the dashboard                                  | Both groups, with their scope and members               |

## Reset Between Walks

1. Clear both children's memory and the stored name codes. It prints `cleared:` and both groups:

   ```bash
   mortar-agent reset
   ```

1. In Mortar, open Settings as Manager. Delete the demo data, then add it again. This removes work added to
   a demo booking, and every saved Mortar AI chat.

## Clean Up After The Demo

1. On the spare phone, open Linked Devices and log the agent out.
1. Remove the five parts with their memory, session, groups and received papers, then the keys:

   ```bash
   docker compose -p mortar-agent --env-file ~/.mortar-agent/compose.env -f deploy/mortar.compose.yml down -v
   rm -r ~/.mortar-agent
   ```

1. On the Mortar server, remove the six variables. In the Anthropic console, delete the agent's key.
1. If you made a separate Linux user, remove it with its home folder.

## Fix A Problem

Run `mortar-agent doctor` first. It names the part that is broken and what to do. The
[runbook](../docs/operations/agent-runbook.md) has the steps for a silent bot, a lost WhatsApp link and a roll back.

| What you see                               | What to do                                                                                     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| The bot posts nothing in a group           | Compare the group's members with the list on **Chats**. Everyone but the bot must be on it     |
| The bot posts a plain sentence from Mortar | The child was slow, failed or wrote a reply that did not pass the checks. The sentence is true |
| Nothing works after the machine restarted  | Run `./setup.sh`. It repairs the network that the bridge and the gateway share                 |

## Develop

The core is a copy of the reference chatbot, AIRA, at a pinned commit. The Mortar parts are `src/agent/`, `src/group/`,
`bridge/`, `characters/mortar/`, `prompts/mortar*.md`, `setup.sh` and `deploy/mortar.compose.yml`. Documents that do not mention Mortar describe
the core.

| Command             | What it does     |
| ------------------- | ---------------- |
| `bun run typecheck` | Checks the types |
| `bun run lint`      | Runs Biome       |
| `bun run test`      | Runs the tests   |

- [`docs/trd/agent.md`](docs/trd/agent.md): the scopes, gateway, checks, tokens and memory.
- [`docs/TRD.md`](docs/TRD.md): the core and its modules.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`AGENTS.md`](AGENTS.md): how to make a change.
- [`SECURITY.md`](SECURITY.md): how to report a vulnerability.

## Licence

Copyright (c) 2026 TolongLabs. All rights reserved.
[TolongLabs Proprietary Source-Available Licence 1.0](LICENSE)
