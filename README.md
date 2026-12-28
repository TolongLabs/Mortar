<a id="readme-top"></a>

<!-- PROJECT LOGO -->

<br />
<div align="center">
  <a href="https://mortar-d18f.onrender.com">
    <img src="docs/assets/hero.jpg" alt="Mortar follows a home from booking to signed SPA. Unit A-12-03 at Aster Heights has loan approval and awaits signing." width="100%">
  </a>

  <h1>Mortar</h1>

  <p>
    A workspace for Malaysian property developers to track each booking from deposit to signed Sale and Purchase Agreement (SPA), see who needs to act next and estimate how many buyers will sign.
    <br />
    <a href="https://mortar-d18f.onrender.com"><strong>Live Demo &rarr;</strong></a>
    &middot;
    <a href="#walkthrough-film">Watch The Walkthrough</a>
    &middot;
    <a href="#guided-tour">Take The Guided Tour</a>
    &middot;
    <a href="docs/README.md">Documentation</a>
    &middot;
    <a href="docs/USER-GUIDE.md">User Guide</a>
    &middot;
    <a href="https://github.com/TolongLabs/Mortar/issues/new?template=bug.yml">Report a Bug</a>
    <br />
  </p>

[![Release][release-badge]][release-url]
[![TypeScript][typescript-badge]][typescript-url]
[![Bun][bun-badge]][bun-url]
[![React][react-badge]][react-url]
[![Vite][vite-badge]][vite-url]
[![Tailwind CSS][tailwindcss-badge]][tailwindcss-url]
[![Three.js][three-badge]][three-url]
[![PostgreSQL][postgres-badge]][postgres-url]
[![Render][render-badge]][render-url]
[![Vitest][vitest-badge]][vitest-url]
[![Licence][licence-badge]](LICENSE)

</div>

<!-- TABLE OF CONTENTS -->

## Table Of Contents

<details>
  <summary>Expand</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#links">Links</a></li>
        <li><a href="#walkthrough-film">Walkthrough Film</a></li>
        <li><a href="#guided-tour">Guided Tour</a></li>
        <li><a href="#screenshots">Screenshots</a></li>
        <li><a href="#how-it-works">How It Works</a></li>
        <li><a href="#features">Features</a></li>
        <li><a href="#architecture">Architecture</a></li>
        <li><a href="#project-structure">Project Structure</a></li>
        <li><a href="#tech-stack">Tech Stack</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
        <li><a href="#run-tests">Run Tests</a></li>
      </ul>
    </li>
    <li><a href="#safety-by-construction">Safety By Construction</a></li>
    <li><a href="#engineering-highlights">Engineering Highlights</a></li>
    <li><a href="#documentation">Documentation</a></li>
    <li><a href="#team">Team</a></li>
    <li><a href="#ai-disclosure">AI Disclosure</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

<!-- ABOUT THE PROJECT -->

<a id="about-the-project"></a>

## About The Project

**A buyer has paid a deposit. Can the developer count on the sale?** The launch report says the unit is booked. Sales has a message from the buyer about a cheaper apartment next door. Loan Admin has an email from the bank asking for three months of payslips. Who calls the buyer first?

In our [survey of eight property practitioners](/docs/research/practitioner-survey/README.md), **seven named loan rejection or insufficient financing as the biggest reason bookings fall through**. Five put incomplete documents in their top three. We used this small survey to decide which delays to highlight. All bookings in the demo are synthetic.

Mortar gives Sales, Loan Admin and Legal **one record per booking**. Each desk sees the next action and the message or document behind it. Managers can tell how many buyers have signed, how many are likely to sign by day 30 and which units still need attention.

<a id="links"></a>

### Links

| Resource             | Link                                                      |
| -------------------- | --------------------------------------------------------- |
| Live Demo            | <https://mortar-d18f.onrender.com>                        |
| Walkthrough Film     | [Watch Friday At Three in this README](#walkthrough-film) |
| Guided Tour          | [Follow one booking across four desks](#guided-tour)      |
| API Health           | <https://mortar-d18f.onrender.com/api/health>             |
| Documentation        | [Index by question](/docs/README.md)                      |
| Product Requirements | [Who uses Mortar and what each desk needs](/docs/PRD.md)  |
| Technical Reference  | [System design, contracts and data model](/docs/TRD.md)   |

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="walkthrough-film"></a>

### Walkthrough Film

https://github.com/user-attachments/assets/f41f02b9-f162-40cd-a42f-058e49bacc77

[Friday At Three](/video/README.md) · 6:52 · [Watch on YouTube](https://youtu.be/q4-FU8XbAp0?si=SynSr8B3Nkl4GOuY) · [Read the script](/video/script.md)

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="guided-tour"></a>

### Guided Tour

1. [Choose a desk](https://mortar-d18f.onrender.com/sign-in) and continue as **Nurul Aina**. No password is required.
2. On **Mortar AI**, select **Take A Guided Tour**, then **Start Tour**.
3. Follow **Lim Wei Keat, unit B-15-08**. Check his message, help the bank get his payslips and confirm the signed SPA with Legal.
4. Open the Manager's forecast and see how **What Works** tests whether a follow-up helped more buyers sign.

The tour runs on a [practice copy](/docs/decisions/0045-guided-tour-one-story.md) in your browser. Its AI replies are scripted. You can approve a task or confirm a signing without changing the shared demo.

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="screenshots"></a>

### Screenshots

<table>
  <tr>
    <td width="50%" valign="top" align="left">
      <img src="docs/assets/screens/mortar-ai.webp" alt="Nurul's Mortar AI home with Lim's message waiting for review" width="100%">
      <br />
      <strong>Mortar AI</strong> · Nurul sees what needs her attention before she asks a question.
    </td>
    <td width="50%" valign="top" align="left">
      <img src="docs/assets/screens/today.webp" alt="Sales Overview with a buyer to call first and the next cases in order" width="100%">
      <br />
      <strong>Overview</strong> · Sales sees who to call first, why and what to say.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="left">
      <img src="docs/assets/screens/case.webp" alt="Lim's message about a cheaper home beside the proposal to record buyer hesitation" width="100%">
      <br />
      <strong>Booking</strong> · Read Lim's own words before confirming, disputing or dismissing Mortar AI's suggestion.
    </td>
    <td width="50%" valign="top" align="left">
      <img src="docs/assets/screens/sales-chart.webp" alt="Three buildings at Aster Heights with units coloured by booking status" width="100%">
      <br />
      <strong>Sales Chart</strong> · Find units with an approved loan and no signing date in the building or the grid.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="left">
      <img src="docs/assets/screens/legal.webp" alt="Legal queue showing the law firm and days waited for each unsigned agreement" width="100%">
      <br />
      <strong>Legal</strong> · Separate buyers waiting for an appointment from those who have a date and still need to sign.
    </td>
    <td width="50%" valign="top" align="left">
      <img src="docs/assets/screens/forecast.webp" alt="Manager's forecast with the recorded signing rate, booked value and expected value by day 30" width="100%">
      <br />
      <strong>Forecast</strong> · Compare the full value of open bookings in the estimate with the value expected to sign by day 30.
    </td>
  </tr>
</table>

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="how-it-works"></a>

### How It Works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/diagrams/booking-journey-dark.svg" />
    <img src="docs/assets/diagrams/booking-journey-light.svg" alt="Sales records the deposit, Loan Admin follows each bank application through the offer, and Legal sets the appointment and records the signed SPA." width="100%" />
  </picture>
</p>

1. **Book A Unit.** Sales reviews a single booking in chat or imports a spreadsheet. Mortar flags a unit that another open booking already holds.
2. **Collect The Papers.** Staff can see what the buyer has supplied and what each bank still needs. One message asks for the missing items in English or Bahasa Malaysia.
3. **Apply To Banks.** Loan Admin downloads a draft and the papers, sends the email in a mail app and marks the application as sent. Each bank has its own record.
4. **Check The Offer.** Staff check the bank, amount and terms against the letter. Recording the buyer's acceptance moves the booking to Legal.
5. **Record The Signing.** Legal tracks the appointment and confirms the signed SPA. The Manager can now see the recorded outcome alongside the estimate for open bookings.

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="features"></a>

### Features

| Feature                          | What The Team Gets                                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Mortar AI**                    | A daily thread and a conversation for each booking. Ask what changed, review an answer with a chart or approve a follow-up task. |
| **Dashboard**                    | A ranked queue for each desk. A Manager can see overdue decisions, compare workloads and request a follow-up.                    |
| **Document Intake**              | Drop in a PDF, photo or Word file. Mortar matches it to a booking or holds it for staff to check.                                |
| **Email**                        | A known banker's message can reach the right booking by its ID. A Manager reviews unknown senders first.                         |
| **WhatsApp**                     | A [separate agent](/agent/README.md) answers questions about missing papers in a linked group and hands uploads to Mortar.       |
| **Slack**                        | The bot can answer across all desks. Only the linked person who requested a change can approve it.                               |
| **Model Context Protocol (MCP)** | Connect an AI client, sign in and grant read-only access to the bookings your profile can see.                                   |
| **What Works**                   | Try a follow-up on randomly assigned groups of simulated buyers. See whether more of them sign before keeping the suggestion.    |

The [user guide](/docs/USER-GUIDE.md) covers the screens. The [connections runbook](/docs/operations/connections-runbook.md) explains which integrations a Manager can enable.

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="architecture"></a>

### Architecture

One Bun process on Render serves the React app and the API. PostgreSQL stores bookings, messages, documents, tasks and events. The browser and server share the rules in `@mortar/core` for deciding who holds a case, what happens next and how a booking counts in the forecast.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/diagrams/access-and-session-dark.svg" />
    <img src="docs/assets/diagrams/access-and-session-light.svg" alt="The browser signs in to the Bun API. The server checks the signed session and filters the PostgreSQL snapshot to the profile's bookings before returning it." width="100%" />
  </picture>
</p>

A message and a confirmed event are separate records. Jev can suggest what a message means. Staff see the source text and decide whether to confirm the reading. The next desk can follow the decision back to its evidence.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/diagrams/event-lifecycle-dark.svg" />
    <img src="docs/assets/diagrams/event-lifecycle-light.svg" alt="A person can confirm a proposed update or enter a fact directly. A disputed event stalls the case and a superseded event remains in its history." width="100%" />
  </picture>
</p>

See the [system overview](/docs/architecture/system.md) and [event model](/docs/architecture/data.md) for the implementation.

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="project-structure"></a>

### Project Structure

```text
Mortar/
├── video/                Walkthrough script, motion graphics and film edit
├── frontend/             React app, desk views, Mortar AI and the guided tour
├── server/
│   ├── src/assistant/    Model adapters, tools, saved chats and approvals
│   ├── src/documents/    Text extraction, OCR and document matching
│   ├── src/flow/         Bank applications, offers and signing steps
│   └── db/               PostgreSQL schema, queries and synthetic data
├── packages/
│   ├── core/             Booking rules, access, forecasting and simulation
│   └── jev/              Typed questions, caching and the local proxy adapter
├── agent/                WhatsApp agent and its bridge to Mortar
├── scripts/              Repository checks and demo recorder
└── docs/                 User guide, architecture, decisions and research
```

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="tech-stack"></a>

### Tech Stack

| Layer     | Technology                                                                                                      |
| --------- | --------------------------------------------------------------------------------------------------------------- |
| Language  | TypeScript across four Bun workspaces                                                                           |
| Frontend  | React 19, Vite 6, Tailwind CSS 4, Radix UI, React Router, Recharts, Three.js and React Three Fiber              |
| Backend   | Bun HTTP server, PostgreSQL 17                                                                                  |
| Documents | unpdf, Mammoth and Tesseract.js                                                                                 |
| AI        | TypeSafe Jev for readings. Gemini, Anthropic or an OpenAI-compatible endpoint for chat and document assistance. |
| Tooling   | ESLint, Prettier, Vitest, Bun test, Husky, commitlint, Gitleaks and GitHub Actions                              |

<p align="right"><a href="#readme-top">&uarr;</a></p>

<!-- GETTING STARTED -->

<a id="getting-started"></a>

## Getting Started

<a id="prerequisites"></a>

### Prerequisites

- Git and [Bun](https://bun.sh/) 1.4.2, the version pinned in [`package.json`](package.json).
- [Docker Compose](https://docs.docker.com/compose/) for the included PostgreSQL 17 setup, or your own local PostgreSQL 17 instance.
- Optional server keys for live AI. The guided tour works without them. See [environment settings](/docs/operations/environments.md).

<a id="installation"></a>

### Installation

```bash
git clone https://github.com/TolongLabs/Mortar.git
cd Mortar
bun install
cp .env.example .env
docker compose up -d --wait
```

For the [included database](docker-compose.yml), set these two lines in the root `.env` file. The server applies the schema on startup.

```dotenv
DATABASE_URL=postgres://mortar:mortar@localhost:5434/mortar
TEST_DATABASE_URL=postgres://mortar:mortar@localhost:5434/mortar_test
```

```bash
bun run dev
```

1. Open <http://localhost:5173/sign-in> and continue as **Robert Khoo** (Manager).
2. Open **Settings** from the profile menu and select **Add Demo Data**.
3. Switch to **Dashboard** and open **Forecast**. The API health check is at <http://localhost:8787/api/health>.

> Use synthetic buyer data only. Anyone can choose a demo profile, including Manager. Keep local development and test databases separate from any shared deployment.

<a id="run-tests"></a>

### Run Tests

```bash
bun run verify                 # Lint, formatting, house style, types, tests and floor guard
bun run build                  # TypeScript and the production frontend bundle
bun run --filter frontend test # UI tests only
bun run --filter server test   # API and database tests
```

The database suites use only `TEST_DATABASE_URL` and skip when it is unset. See [Development](/docs/DEVELOPMENT.md) for workspace commands and [Testing](/docs/architecture/testing.md) for the checks each suite covers.

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="safety-by-construction"></a>

## Safety By Construction

**A payslip on file and a payslip in the bank's hands are two different facts.** Mortar keeps them separate so staff can send a document they already have instead of asking the buyer for it twice.

| Property                  | How It Is Enforced                                                                                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Booking Access**        | The [signed session](/docs/decisions/0008-signed-profile-sessions.md) selects the profile. [Access rules](/packages/core/src/profiles.ts) use confirmed assignments to decide which bookings it can open.    |
| **Document Review**       | [Matching rules](/packages/core/src/documents/decide.ts) can file a clear routine paper automatically. AI-assisted readings, loan approvals and SPA signings always require a person.                        |
| **Human Approval**        | The assistant shows a proposed action before it runs. Only the requester can approve it. [MCP access](/docs/decisions/0040-mcp-sign-in.md) stays read-only.                                                  |
| **Private Conversations** | [Saved chats](/docs/decisions/0051-saved-mortar-ai-chats.md) belong to their author. Mortar checks access again when opening a conversation and withholds turns about bookings the author can no longer see. |
| **Forecast Evidence**     | The [forecast](/docs/architecture/forecast.md) uses confirmed events available at the cutoff. When history is too thin, the report says the estimate is unavailable.                                         |

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="engineering-highlights"></a>

## Engineering Highlights

- **A Forecast You Can Check.** In the screenshot above, 11 of 25 earlier bookings signed by day 30. The estimate of 21 signings covers a different group of 51 open bookings. The [calculation](/packages/core/src/sim/forecast.ts) uses stage and booking age, adds the individual chances and computes a range for the total.
- **One Application Per Bank.** [Booking updates](/docs/decisions/0046-simple-booking-flow.md) take a lock on the booking. A second click on Mark As Sent cannot create a second open application at the same bank.
- **One Set Of Unit States.** The [3D building and accessible grid](/docs/architecture/frontend.md) share the same unit data. The grid also works when WebGL is unavailable.
- **Drawings From Records.** Mortar AI can request a chart or diagram. [Code checks the parts and draws the result](/docs/decisions/0054-diagrams-documents-and-what-ifs.md). A what-if shows how an assumption changes the answer while the forecast stays intact.
- **A Rehearsable Demo.** The [guided tour](/frontend/src/tour/story/script.ts) exercises the app on a disposable copy. A [keyboard walkthrough](/scripts/demo/tour-walk.mjs) checks the targets across screen sizes, themes and reduced motion.

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="documentation"></a>

## Documentation

| Question                                | Document                                                                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Who uses Mortar and why?                | [Product overview](/docs/PRODUCT.md) and [requirements](/docs/PRD.md)                                                   |
| How do I work a booking?                | [User guide](/docs/USER-GUIDE.md) and [glossary](/docs/GLOSSARY.md)                                                     |
| How do I run it locally?                | [Getting started](/docs/GETTING-STARTED.md) and [development](/docs/DEVELOPMENT.md)                                     |
| Where are the contracts and data rules? | [Technical reference](/docs/TRD.md) and [architecture](/docs/architecture/README.md)                                    |
| Why was it built this way?              | [Decision records](/docs/decisions/README.md) and [research](/docs/research/)                                           |
| How do I connect a service?             | [Email, Slack and MCP](/docs/operations/connections-runbook.md) and [WhatsApp agent](/docs/operations/agent-runbook.md) |
| How do I operate it?                    | [Operations runbooks](/docs/operations/README.md)                                                                       |
| How do I contribute?                    | [Contributing](/.github/CONTRIBUTING.md) and [design system](/docs/DESIGN.md)                                           |

The complete index is in [`docs/README.md`](/docs/README.md).

<p align="right"><a href="#readme-top">&uarr;</a></p>

<!-- TEAM -->

<a id="team"></a>

## Team

<div align="center">
<table>
  <tr>
    <td align="center" valign="top" width="50%">
      <a href="https://github.com/AlaskanTuna"><img src="docs/assets/team/AlaskanTuna.png" width="88" alt="AlaskanTuna" /></a><br />
      <a href="https://github.com/AlaskanTuna"><b>@AlaskanTuna</b></a><br />
      <sub>Mortar AI conversations and charts<br />Guided tour and desk overviews<br />WhatsApp agent and deployment</sub>
    </td>
    <td align="center" valign="top" width="50%">
      <a href="https://github.com/Andersonnn7788"><img src="docs/assets/team/Andersonnn7788.png" width="88" alt="Andersonnn7788" /></a><br />
      <a href="https://github.com/Andersonnn7788"><b>@Andersonnn7788</b></a><br />
      <sub>Legal desk and forecast reports<br />Landing page and visual design<br />Architecture diagrams</sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="50%">
      <a href="https://github.com/DrxgClanPC"><img src="docs/assets/team/DrxgClanPC.png" width="88" alt="DrxgClanPC" /></a><br />
      <a href="https://github.com/DrxgClanPC"><b>@DrxgClanPC</b></a><br />
      <sub>Document intake and buyer data masking<br />Booking flow and case history<br />3D unit interiors</sub>
    </td>
    <td align="center" valign="top" width="50%">
      <a href="https://github.com/chaosiris"><img src="docs/assets/team/chaosiris.png" width="88" alt="chaosiris" /></a><br />
      <a href="https://github.com/chaosiris"><b>@chaosiris</b></a><br />
      <sub>Case ownership rules<br />Task outcomes and follow-ups<br />Evidence behind dashboard figures</sub>
    </td>
  </tr>
</table>
</div>

<p align="right"><a href="#readme-top">&uarr;</a></p>

<a id="ai-disclosure"></a>

## AI Disclosure

The team used Claude Code and Codex for development, testing and documentation under the [repository rules](AGENTS.md). A person authorizes publication. Inside Mortar, AI can suggest an update or draft a reply. Staff check the evidence and decide what to record or send.

<p align="right"><a href="#readme-top">&uarr;</a></p>

<!-- LICENSE -->

<a id="license"></a>

## License

Mortar is source-available under the [TolongLabs Proprietary Source-Available Licence 1.0](LICENSE).

<p align="right"><a href="#readme-top">&uarr;</a></p>

<!-- ACKNOWLEDGMENTS -->

<a id="acknowledgments"></a>

## Acknowledgments

- [Kabel](https://kabel.my) ran the YEI 3.0 Youth Innovation Sandbox, where we built Mortar for [Chin Hin Group](https://chinhin.com/)'s booking conversion challenge.
- Eight [property practitioners](/docs/research/practitioner-survey/README.md) from IQI Realty shared where bookings stall and why they fall through.

<p align="right"><a href="#readme-top">&uarr;</a></p>

<!-- MARKDOWN LINKS & IMAGES -->

[release-badge]: https://img.shields.io/github/v/release/TolongLabs/Mortar?style=for-the-badge
[release-url]: https://github.com/TolongLabs/Mortar/releases
[typescript-badge]: https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[typescript-url]: https://www.typescriptlang.org/
[bun-badge]: https://img.shields.io/badge/Bun-000000?style=for-the-badge&logo=bun&logoColor=white
[bun-url]: https://bun.sh/
[react-badge]: https://img.shields.io/badge/React-61DAFB?style=for-the-badge&logo=react&logoColor=black
[react-url]: https://react.dev/
[vite-badge]: https://img.shields.io/badge/Vite-9135FF?style=for-the-badge&logo=vite&logoColor=white
[vite-url]: https://vite.dev/
[tailwindcss-badge]: https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white
[tailwindcss-url]: https://tailwindcss.com/
[three-badge]: https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white
[three-url]: https://threejs.org/
[postgres-badge]: https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white
[postgres-url]: https://www.postgresql.org/
[render-badge]: https://img.shields.io/badge/Render-000000?style=for-the-badge&logo=render&logoColor=white
[render-url]: https://render.com/
[vitest-badge]: https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white
[vitest-url]: https://vitest.dev/
[licence-badge]: https://img.shields.io/badge/Licence-Source_Available-555555?style=for-the-badge
