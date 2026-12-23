# Docs map

Start from your question. Each row names the one file that answers it.

Contents:

1.  [Building and changing the code](#building-and-changing-the-code)
1.  [Product and design](#product-and-design)
1.  [Layout](#layout)
1.  [For coding agents](#for-coding-agents)
1.  [What stays out of docs](#what-stays-out-of-docs)

## Building and changing the code

| I want to know                                              | Open                                                                         |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------- |
| How to set up and run Mortar with demo data                 | [GETTING-STARTED.md](GETTING-STARTED.md)                                     |
| How the system fits together                                | [architecture/](/docs/architecture/README.md)                                |
| What a Mortar word means: booking, case, SPA, LO, Today     | [GLOSSARY.md](GLOSSARY.md)                                                   |
| Why something is built as it is                             | [decisions/](/docs/decisions/README.md)                                      |
| Which file in the React app does what                       | [architecture/frontend.md](/docs/architecture/frontend.md)                   |
| What each API route takes, returns and refuses              | [architecture/api.md](/docs/architecture/api.md)                             |
| What the database holds, and how an event becomes a fact    | [architecture/data.md](/docs/architecture/data.md)                           |
| How the demo bookings are generated                         | [architecture/simulation.md](/docs/architecture/simulation.md)               |
| How the forecast and its accuracy check are computed        | [architecture/forecast.md](/docs/architecture/forecast.md)                   |
| How a booking's financing risk is scored                    | [architecture/financing-risk.md](/docs/architecture/financing-risk.md)       |
| What Mortar AI reads, proposes and may never do             | [architecture/mortar-ai.md](/docs/architecture/mortar-ai.md)                 |
| Where each access and buyer-data rule is enforced           | [architecture/security-privacy.md](/docs/architecture/security-privacy.md)   |
| How tests are laid out and run                              | [architecture/testing.md](/docs/architecture/testing.md)                     |
| How `main` reaches the live demo                            | [architecture/deploy-ci.md](/docs/architecture/deploy-ci.md)                 |
| How to run, test or operate anything day to day             | [DEVELOPMENT.md](DEVELOPMENT.md)                                             |
| How to deploy, reset the demo or roll back                  | [operations/](/docs/operations/README.md)                                    |
| How local, CI and live environments differ                  | [operations/environments.md](/docs/operations/environments.md)               |
| What to watch: health, logs, workflows, and gaps            | [operations/monitoring.md](/docs/operations/monitoring.md)                   |
| Schema on boot, databases, reset, backups, retention        | [operations/database.md](/docs/operations/database.md)                       |
| What to do when the live demo breaks                        | [operations/incident-runbook.md](/docs/operations/incident-runbook.md)       |
| How to run the WhatsApp agent, and fix it when it is silent | [operations/agent-runbook.md](/docs/operations/agent-runbook.md)             |
| How the WhatsApp agent is set up and how it works           | [agent/README.md](/agent/README.md)                                          |
| How to connect Slack or an AI agent in Settings             | [operations/connections-runbook.md](/docs/operations/connections-runbook.md) |
| How a change goes from an issue to `main`                   | [CONTRIBUTING.md](/.github/CONTRIBUTING.md)                                  |
| How to draw or update a diagram                             | [assets/diagrams/](/docs/assets/diagrams/README.md)                          |
| How to write and lay out a doc                              | [agents/markdown-style.md](/docs/agents/markdown-style.md)                   |

## Product and design

| I want to know                                             | Open                                                                                                                                              |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| What problem Mortar solves, and for whom                   | [PRODUCT.md](PRODUCT.md)                                                                                                                          |
| What Mortar must do, screen by screen                      | [PRD.md](PRD.md)                                                                                                                                  |
| What each persona sees and clicks, screen by screen        | [USER-GUIDE.md](USER-GUIDE.md)                                                                                                                    |
| Which technical document holds what                        | [TRD.md](TRD.md)                                                                                                                                  |
| How every screen looks                                     | [DESIGN.md](DESIGN.md)                                                                                                                            |
| Design references: icons, motion, the video pipeline       | [research/design/](/docs/research/design/README.md)                                                                                               |
| The three posts the v2 design was drawn from               | [research/source/design-references/](/docs/research/source/design-references/README.md)                                                           |
| The competition brief and what the sponsor asked for       | [research/source/brief.md](/docs/research/source/brief.md)                                                                                        |
| What practitioners told us                                 | [research/source/interview.md](/docs/research/source/interview.md), [research/practitioner-survey/](/docs/research/practitioner-survey/README.md) |
| What chat-centric agent apps do, before the Mortar AI page | [research/mortar-ai-chat/](/docs/research/mortar-ai-chat/README.md)                                                                               |
| The research behind a screen or a feature                  | [research/](/docs/research/)                                                                                                                      |
| The finals pitch, script and demo run sheet (team only)    | Private repo [TolongLabs/mortar-presentation](https://github.com/TolongLabs/mortar-presentation)                                                  |
| How to draw a floor plan the 3D unit view can read         | [cad/README.md](/docs/cad/README.md)                                                                                                              |

## Layout

```text
docs/
  README.md           this map
  GETTING-STARTED.md  clone to a running app
  GLOSSARY.md         every Mortar term
  DEVELOPMENT.md      run, test and operate
  PRODUCT.md          the problem, the users and the case for Mortar
  PRD.md              what Mortar must do
  TRD.md              index of the technical documents
  DESIGN.md           how every screen looks
  architecture/       how each part works
  decisions/          why: one record per decision
  operations/         deploying, demo data, incidents
  research/           studies, design references and the sponsor's source material
  cad/                floor plan samples for the 3D unit view
  assets/             images, brand marks, diagrams and past verification screenshots
  agents/             the rules coding agents load
```

A new document goes in the folder for its kind. Only entry documents sit at the root, named in capitals.

## For coding agents

The agent rules live in [`AGENTS.md`](/AGENTS.md), which imports [`agents/`](/docs/agents/). Area rules live in `.claude/rules/`.

## What stays out of docs

Docs say how the system works and what is decided. Progress, open questions and to-dos live in GitHub issues, and history lives in git and pull requests. The rule is in [`agents/rules.md`](/docs/agents/rules.md).
