# Decision records

Each file here records one decision in force: what Mortar does, why, and what it costs. Read the record before you change what it covers.

Contents:

1.  [Format](#format)
1.  [Writing a record](#writing-a-record)
1.  [Changing a decision](#changing-a-decision)
1.  [Index](#index)

## Format

Every record follows [`template.md`](template.md).

| Section      | Holds                                                            |
| ------------ | ---------------------------------------------------------------- |
| Title        | The decision, as one present-tense sentence                      |
| Contents     | Links to the five sections, right under the title                |
| Context      | The problem and the forces, in at most five sentences            |
| Decision     | What Mortar does, in one to three sentences                      |
| Consequences | Three to five bullets: what it makes easier, costs and rules out |
| Alternatives | One row per option not taken, with one sentence on why           |
| References   | The issues, code paths and docs that hold the evidence           |

- **A record in this folder is in force.** It carries no status, date or author. A proposed record lives in its pull request until it merges.
- **Evidence stays on GitHub.** Measurements and discussion live on the issue; the record states the outcome and links it.
- **Keep it short.** One decision per record, about 50 lines. A table cell holds one sentence.

## Writing a record

1. **When:** a change picks between options a later developer would ask "why" about, such as a service, a library, a protocol, a data shape or a rule the code enforces.
2. **Number and name:** take the next free number and name the file after the topic, not the answer: `0006-single-bun-server.md`.
3. **Title:** the decision as one sentence, so the index reads as a list of what is true.
4. **Index:** add its row below in the same pull request.
5. **Timing:** the record merges with the pull request that makes the change, or before it.

## Changing a decision

- **The answer changes:** rewrite the record in place, in the pull request that changes the code. The old choice becomes a row under Alternatives, with why it lost. The number and file name stay, so links keep working, and git keeps the old text.
- **The question goes away:** delete the record and its index row. Its number is not reused.

## Index

| No.                                                | Decision                                                                                                                                           | Area         |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| [0001](0001-synthetic-buyer-data.md)               | Mortar holds synthetic buyer data only, with no real purchaser records                                                                             | Product      |
| [0002](0002-single-developer-deployment.md)        | Each Mortar deployment serves one property developer instance                                                                                      | Product      |
| [0003](0003-advisory-financing-risk.md)            | Financing risk stays advisory and does not gate bookings                                                                                           | Product      |
| [0004](0004-spreadsheet-booking-intake.md)         | Booking intake imports spreadsheets beside existing systems and dates new bookings to today in Malaysia                                            | Product      |
| [0005](0005-existing-outreach-channels.md)         | Staff keep external outreach in existing buyer, banker and solicitor channels, and Mortar answers only in a linked WhatsApp group                  | Product      |
| [0006](0006-single-bun-server.md)                  | One Bun server process serves both the API and the compiled frontend                                                                               | Server       |
| [0007](0007-shared-domain-core.md)                 | The browser and server share pure domain rules in `@mortar/core`                                                                                   | Server       |
| [0008](0008-signed-profile-sessions.md)            | Signed server sessions enforce profile data access, booking imports and task status changes                                                        | Server       |
| [0009](0009-shared-settings-and-inventory.md)      | Project settings are shared and Manager-owned, and inventory exposes held unit keys only                                                           | Server       |
| [0010](0010-persona-routes-and-workspace-reset.md) | Public pages stay outside the app shell, `PERSONA_PAGES` drives navigation and guards, and profile switching clears workspace state                | Frontend     |
| [0011](0011-manager-today-queue.md)                | The Manager works one overdue queue on Today without percentages or Jev scores                                                                     | Frontend     |
| [0012](0012-confirmed-events-and-stalls.md)        | Confirmed events determine case stages, and confirmed crises stall on the same day                                                                 | Data         |
| [0013](0013-task-close-out-followup.md)            | Closing a task records its result and raises any follow-up task in one transaction                                                                 | Data         |
| [0014](0014-stage-weighted-poisson-forecast.md)    | The 30-day forecast weights live bookings by historical SPA conversion with an exact Poisson-binomial range                                        | Data         |
| [0015](0015-weekly-forecast-rates-live-cases.md)   | Historical forecast rates refresh weekly while current case state stays live                                                                       | Data         |
| [0016](0016-single-forecast-and-history-reach.md)  | Every surface reads one forecast calculation, counts open cases for stalls and live cases for forecasts, and gates cohort reports on history reach | Data         |
| [0017](0017-snapshot-cache-invalidation.md)        | Database snapshots are cached until a write or explicit invalidation clears them                                                                   | Data         |
| [0018](0018-separate-jev-and-gemini.md)            | Mortar AI keeps Jev classification separate from question answering, on a swappable provider                                                       | AI           |
| [0019](0019-ask-mortar-ai-read-only-tools.md)      | Ask Mortar AI requires separate approval for each proposed change                                                                                  | AI           |
| [0020](0020-rule-based-default-next-step.md)       | Rule-based logic supplies the default next step, and a step What Works kept can take its place                                                     | AI           |
| [0021](0021-validated-playbooks-and-coverage.md)   | Playbook guidance requires a named reviewer, and question matching gates on query coverage                                                         | AI           |
| [0022](0022-flat-ledger-and-color-tokens.md)       | One semantic token set serves light and dark modes, and status tones always carry a word                                                           | Design       |
| [0023](0023-typography-density-and-controls.md)    | The UI replaces native controls with restyled Radix primitives and standardizes on Lucide icons                                                    | Design       |
| [0024](0024-bun-workspace-toolchain.md)            | Bun runs every workspace check, with server source and database tests in separate processes                                                        | Tooling      |
| [0025](0025-isolated-test-database.md)             | Database integration tests require `TEST_DATABASE_URL` and never read `DATABASE_URL`                                                               | Tooling      |
| [0026](0026-graph-built-locally.md)                | The Graphify graph is built locally and never committed                                                                                            | Tooling      |
| [0027](0027-house-style-check.md)                  | No em dash and no emoji appear anywhere, held by `scripts/house-style.ts`                                                                          | Tooling      |
| [0028](0028-archify-diagrams.md)                   | Diagrams are Archify sources rendered to light and dark SVG pairs with the tokens of `docs/DESIGN.md`                                              | Tooling      |
| [0029](0029-pull-request-header.md)                | Every pull request opens with a header checked by `scripts/pr-header.ts`                                                                           | Process      |
| [0030](0030-git-hooks-and-ci-enforcement.md)       | Claude Code runs no PreToolUse or PostToolUse hook, and git hooks with CI hold the rules                                                           | Process      |
| [0031](0031-v2-soft-ledger-design-system.md)       | The app shell uses the v2 Soft Ledger design system                                                                                                | Design       |
| [0033](0033-mcp-agent-access.md)                   | An agent reads Mortar through a read-only MCP endpoint as one profile per credential                                                               | Security     |
| [0034](0034-manager-forecast-one-scenario.md)      | The Manager Forecast leads with one planning scenario and labels its lift an assumption                                                            | Forecast     |
| [0035](0035-body-text-in-inter.md)                 | Every line the app sets is Inter, lead lines included, only the landing uses Manrope, and no serif is loaded                                       | Design       |
| [0036](0036-public-pages-gsap-scroll-story.md)     | The landing stands alone with its own look and a lazily loaded GSAP and Lenis scroll story, and the other public pages use v2 tokens               | Design       |
| [0037](0037-connections-from-settings.md)          | Managers configure the team channel and MCP access in Settings when the environment leaves them unset                                              | Security     |
| [0038](0038-slack-assistant.md)                    | Slack reads company-wide and writes only as the linked member who asked and approved                                                               | Security     |
| [0039](0039-email-intake.md)                       | Email providers deliver messages through one write-only intake route                                                                               | Security     |
| [0040](0040-mcp-sign-in.md)                        | A person connects an AI app to the MCP door by signing in to Mortar with OAuth 2.1                                                                 | Security     |
| [0041](0041-sidebar-quiet-group-labels.md)         | The sidebar groups its links under quiet labels that never fold                                                                                    | Design       |
| [0042](0042-papers-on-file-and-person-confirms.md) | A paper the buyer gave us is kept on file apart from what the bank has, and a person confirms every loan approval and SPA signing                  | Product      |
| [0043](0043-what-works-fair-test.md)               | Mortar keeps a next step only after a fair test on new bookings, with no approval and one Undo                                                     | Data         |
| [0044](0044-open-whatsapp-link-from-the-server.md) | The Open WhatsApp link is a server redirect that holds the phone number and the message                                                            | Security     |
| [0045](0045-guided-tour-one-story.md)              | The Guided Tour tells one booking's story across all four desks, on a practice copy in the browser                                                 | Frontend     |
| [0046](0046-simple-booking-flow.md)                | One page per booking shows the next step, the story and the details, and never sends mail                                                          | Architecture |
| [0047](0047-whatsapp-group-intake.md)              | Mortar answers in linked WhatsApp groups: its rules own the facts, and a model outside Mortar words them                                           | Security     |
| [0048](0048-scoped-agent-read-keys.md)             | An outside agent reads Mortar with scoped keys that Mortar enforces, and writes nothing                                                            | Security     |
| [0049](0049-claude-haiku-native-provider.md)       | Mortar AI can run on Claude Haiku through its own Messages API adapter                                                                             | AI           |
| [0050](0050-agent-in-this-repository.md)           | The WhatsApp agent lives in this repository as its own package, and its host pulls what passed                                                     | Architecture |
| [0051](0051-saved-mortar-ai-chats.md)              | A saved Mortar AI thread is a private working note, not a record of the sale                                                                       | Security     |
| [0052](0052-today-asks-booking-threads.md)         | Today reads and asks the booking threads Mortar saves, one level deep and read-only                                                                | AI           |
| [0053](0053-projections-and-composed-drawings.md)  | Mortar AI may project and compose drawings, with every figure in them checked by code                                                              | AI           |
| [0054](0054-diagrams-documents-and-what-ifs.md)    | Mortar AI describes diagrams and documents as parts, and code checks and draws them                                                                | AI           |
