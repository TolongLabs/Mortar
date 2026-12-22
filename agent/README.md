# Mortar Agent

A WhatsApp assistant for [Mortar](https://github.com/TolongLabs/Mortar), a booking tool for a property developer. It
answers in two groups, reads only what each group may see, and hands a buyer's papers to Mortar.

It is a prototype for a demo with made-up data. WhatsApp does not allow unofficial clients and may restrict the number,
so use a spare number and groups of people you know.

1. [Change How The Bot Talks](#change-how-the-bot-talks)
1. [How It Works](#how-it-works)
1. [What You Need](#what-you-need)
1. [Set Up The Host](#set-up-the-host)
1. [Set The Keys](#set-the-keys)
1. [Start The Children](#start-the-children)
1. [Pair The Spare Number](#pair-the-spare-number)
1. [Create The Groups](#create-the-groups)
1. [Start The Gateway](#start-the-gateway)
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

| Part           | What it does                                                                       | Where it runs                |
| -------------- | ---------------------------------------------------------------------------------- | ---------------------------- |
| Bridge         | Holds the WhatsApp session. It comes from Hermes Agent, not from this repository   | The host, port 3010          |
| Gateway        | Joins the bridge, Mortar and the children. It hides names and numbers from a model | The host, dashboard on 9980  |
| External child | Answers the group of one booking, about its papers only                            | A container, 9981 and 9991   |
| Internal child | Answers one staff member's group, about their own bookings                         | A container, 9982 and 9992   |
| Mortar         | Holds every fact. The agent can read and send in papers, and can change no booking | Your Mortar server, on HTTPS |

Every port listens on `127.0.0.1` only. [Mortar Children](docs/trd/agent.md) is the full contract.

## What You Need

- A Linux machine that stays on, with `git`, `curl`, `openssl`, Node.js 24 or later, Bun 1.4.4 and Docker with Compose.
- A Mortar server on HTTPS where you can set environment variables, with its demo data added.
- An Anthropic API key made for this agent only.
- Three phones with WhatsApp: the spare number (the bot), one that plays the buyer, and one that plays the sales agent.

## Set Up The Host

On a machine that holds your own keys, run the agent as a separate Linux user with
[rootless Docker](https://docs.docker.com/engine/security/rootless/), and never add that user to the `docker` group.
Do every step below as that user.

1. Get the agent and build it. The dashboard has its own build:

   ```bash
   mkdir -p ~/mortar-agent && cd ~/mortar-agent
   git clone https://github.com/TolongLabs/Mortar.git app
   cd app/agent
   bun install --frozen-lockfile && bun run build
   (cd site && bun install --frozen-lockfile && bun run build)
   ```

1. Build the children's image. On an ARM machine, write `arm64`:

   ```bash
   docker build -f deploy/Dockerfile --build-arg TARGETARCH=amd64 -t mortar-agent:local .
   ```

1. Get the bridge at the commit this agent was tested with:

   ```bash
   git clone https://github.com/NousResearch/hermes-agent.git ~/mortar-agent/whatsapp
   cd ~/mortar-agent/whatsapp && git checkout 48be2e0e4d
   cd scripts/whatsapp-bridge && npm ci
   mkdir -p ~/.hermes/document_cache ~/.hermes/image_cache ~/.hermes/audio_cache
   ```

The rest of this page runs from `~/mortar-agent/app/agent`.

## Set The Keys

Make four different keys, each with its own `openssl rand -hex 32`: an intake key, an external key, an internal key and an owner
token.

1. On the Mortar server, set these and restart it:

   | Variable                  | Value              |
   | ------------------------- | ------------------ |
   | `WHATSAPP_INTAKE_KEY`     | The intake key     |
   | `WHATSAPP_BOOKINGS`       | `BK-9009`          |
   | `AGENT_EXTERNAL_KEY`      | The external key   |
   | `AGENT_EXTERNAL_BOOKINGS` | `BK-9009`          |
   | `AGENT_INTERNAL_KEY`      | The internal key   |
   | `AGENT_INTERNAL_PROFILE`  | `sales-nurul-aina` |

1. On the host, make five empty files that only you can read. Git ignores all of them:

   ```bash
   (umask 077 && touch deploy/.env deploy/external.env deploy/internal.env deploy/gateway.env deploy/bridge.env)
   ```

1. Fill them in with an editor, one variable on each line:

   | File           | Lines                                                                                   |
   | -------------- | --------------------------------------------------------------------------------------- |
   | `.env`         | `AGENT_BOOKING=BK-9009`, `MORTAR_MCP_URL=https://<your Mortar>/api/mcp`                 |
   | `external.env` | `MORTAR_KEY=<external key>`, `LLM_API_KEY=<Anthropic key>`, `OWNER_TOKEN=<owner token>` |
   | `internal.env` | `MORTAR_KEY=<internal key>`, `LLM_API_KEY=<Anthropic key>`, `OWNER_TOKEN=<owner token>` |
   | `gateway.env`  | `WHATSAPP_INTAKE_KEY=<intake key>`, `OWNER_TOKEN=<owner token>`                         |
   | `bridge.env`   | `WHATSAPP_ALLOWED_USERS=<buyer phone>,<agent phone>`, `WHATSAPP_REPLY_PREFIX=`          |

   Write the phones with their country code and digits only. With no allowed users the bridge drops every message.
   Leave `WHATSAPP_REPLY_PREFIX` empty, or each reply starts with the bridge's own header.

1. Write the children's config. It holds no key, and the containers must be able to read it:

   ```bash
   sed "s|hostDataDir: ''|hostDataDir: '/data'|" config.yml > deploy/config.yml
   chmod 644 deploy/config.yml
   ```

## Start The Children

```bash
docker compose -f deploy/agent.compose.yml up -d --wait
curl -fsS http://127.0.0.1:9981/health
curl -fsS http://127.0.0.1:9982/health
```

The first command returns when both children are healthy, within about a minute. If it fails, read
`docker compose -f deploy/agent.compose.yml logs`.

## Pair The Spare Number

Run one bridge only on a session, and stop if WhatsApp refuses the login. Repeated tries can get the number banned.

1. Start pairing in a terminal, with an empty session folder:

   ```bash
   node scripts/pair.mjs --bridge ~/mortar-agent/whatsapp/scripts/whatsapp-bridge \
     --session ~/mortar-agent/session
   ```

1. Type the spare number with its country code. It stays hidden.
1. On the spare phone, open WhatsApp, Linked Devices, Link A Device, then Link With Phone Number Instead. Type the
   8-character code from the terminal.
1. Keep the phone online until the terminal says `Paired. The session is saved.`, about one minute.
1. On the spare phone, set the profile name to `Mortar Assistant (Automated)`.
1. Start the bridge and leave it running in its own terminal:

   ```bash
   node --env-file=deploy/bridge.env scripts/bridge-once.mjs \
     ~/mortar-agent/whatsapp/scripts/whatsapp-bridge/bridge.js \
     --port 3010 --session ~/mortar-agent/session --mode bot
   ```

It prints `WhatsApp connected!`. `scripts/bridge-once.mjs` stops the bridge for good when WhatsApp refuses the login.
Without it, the bridge tries again every 3 seconds. If it stops with `WhatsApp refused the connection`, do not start it
again: check the spare phone first.

The bridge's output holds real phone numbers. Keep it out of issues and screenshots.

## Create The Groups

Create both groups from a phone that is not the spare one. A group must hold exactly these members, or the agent posts
nothing in it.

| Group    | Members                                   |
| -------- | ----------------------------------------- |
| External | The buyer phone, the agent phone, the bot |
| Internal | The agent phone, the bot                  |

1. Print the ids, then send one message from each phone in each group. Press Ctrl+C when you have them all:

   ```bash
   node dist/src/group/main.js --list
   ```

1. Copy the example config, which git ignores under its new name:

   ```bash
   cp group.example.yml group.yml && chmod 600 group.yml
   ```

1. Fill in `group.yml`:

   | Field                    | Value                                                                              |
   | ------------------------ | ---------------------------------------------------------------------------------- |
   | `mortar`                 | `https://<your Mortar>/api/intake/whatsapp`                                        |
   | `mediaDirs`              | The three `.hermes` folders you made, as full paths                                |
   | `stateFile`              | A full path in a folder that exists, such as `/home/<you>/mortar-agent/state.json` |
   | `groups[].id`            | The group id from `--list`. Never type one by hand                                 |
   | `groups[].members[].ids` | Every sender id that `--list` printed for that phone                               |

   Write each member id as `<digits>@s.whatsapp.net` or `<digits>@lid`. When `--list` shows a device number after the
   digits, such as `<digits>:12@lid`, leave out `:12`.

   Leave the names, roles, ports and `profileId` as they are for the demo.

## Start The Gateway

```bash
node --env-file=deploy/gateway.env dist/src/group/main.js
```

It logs `group.ready` with `groups: 2`. Open the dashboard at `http://127.0.0.1:9980` and sign in with the owner token.

## Run The Walk

Start from fresh demo data in Mortar, signed in as Nurul Aina. The four PDFs are in Mortar's repository, in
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

1. Stop the gateway with Ctrl+C. Leave the children running.
1. Clear both children's memory and the stored name codes:

   ```bash
   node --env-file=deploy/gateway.env dist/src/group/main.js --reset
   ```

   It prints `cleared: external, internal`.

1. In Mortar, open Settings as Manager. Delete the demo data, then add it again. This removes work added to a demo booking.
1. Start the gateway again.

## Clean Up After The Demo

1. On the spare phone, open Linked Devices and log the agent out.
1. Stop the gateway and the bridge with Ctrl+C.
1. Remove the children and their memory:

   ```bash
   docker compose -f deploy/agent.compose.yml down -v
   ```

1. Delete the session, the ids and the keys. If your `stateFile` has another path, use that path:

   ```bash
   rm -r ~/mortar-agent/session
   rm -f ~/mortar-agent/state.json ~/mortar-agent/state.json.next group.yml
   rm -f deploy/.env deploy/external.env deploy/internal.env deploy/gateway.env deploy/bridge.env
   ```

1. Look in the three `~/.hermes` cache folders, and delete the papers and photos from the demo. Another Hermes agent of
   the same Linux user keeps its files there too.
1. On the Mortar server, remove the six variables. In the Anthropic console, delete the agent's key.
1. If you made a separate Linux user, remove it with its home folder.

## Fix A Problem

| What you see                               | What to do                                                                                      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| A child starts again and again             | Read its log. `LLM_API_KEY`, another key, `AGENT_BOOKING` or the `/data` path is missing        |
| `--list` prints nothing                    | Check that the bridge runs, the phone is in `WHATSAPP_ALLOWED_USERS` and the gateway is stopped |
| The log says `group.members_differ`        | The group's members are not exactly those in `group.yml`, plus the bot                          |
| The bot posts a plain sentence from Mortar | The child was slow, failed or wrote a reply that did not pass the checks. The sentence is true  |
| `/api/mcp` or the intake answers 401       | The key on the host differs from the one on the Mortar server                                   |
| `--reset` refuses                          | The gateway still runs                                                                          |
| The image build says `Unsupported`         | Pass `--build-arg TARGETARCH=amd64`, or `arm64`                                                 |

## Develop

The core is a copy of the reference chatbot, AIRA, at a pinned commit. The Mortar parts are `src/agent/`, `src/group/`,
`characters/mortar/`, `prompts/mortar*.md` and `deploy/agent.compose.yml`. Documents that do not mention Mortar describe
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
