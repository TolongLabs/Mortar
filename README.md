<br />
<div align="center">
  <img src="docs/assets/hero.jpg" alt="Mortar. From booking to signed SPA. Aster Heights unit A-12-03 has loan approval and awaits signing." width="100%">

  <p>
    <b>Know which bookings will really become sales.</b><br />
    One live view of every booking across Sales, Loan Admin and Legal, until the SPA is signed.
  </p>

[![TypeScript][TypeScript-badge]][TypeScript-url] [![React][React-badge]][React-url] [![Bun][Bun-badge]][Bun-url] [![Tailwind][Tailwind-badge]][Tailwind-url] [![Licence][Licence-badge]](LICENSE)

<a href="https://mortar-d18f.onrender.com"><strong>Live Demo »</strong></a> &middot; <a href="docs/README.md">Docs</a> &middot; <a href="https://github.com/TolongLabs/Mortar/issues/new/choose">Report A Bug</a>

</div>

## About

A property launch reports its bookings as sales. A share of them never reach a signed Sale & Purchase Agreement (SPA): the loan is rejected, the buyer withdraws, or the paperwork stalls. Each one holds a unit off the market for weeks, and the cash forecast counts it anyway.

Mortar tracks every booking from deposit to signed SPA, shows each desk what to chase today, and forecasts only the bookings likely to sign.

Built for the YEI 3.0 Youth Innovation Sandbox by [Kabel](https://kabel.my), on [Chin Hin Group](https://chinhin.com/)'s booking conversion challenge.

## Screenshots

The running app on the seeded demo dataset. The data is simulated.

<table>
  <tr>
    <td width="33%">
      <img src="docs/assets/screens/sign-in.webp" alt="Sign In" width="100%">
      <br /><strong>Sign In</strong>
    </td>
    <td width="33%">
      <img src="docs/assets/screens/today.webp" alt="Today, Sales Admin" width="100%">
      <br /><strong>Today, Sales Admin</strong>
    </td>
    <td width="33%">
      <img src="docs/assets/screens/today-manager.webp" alt="Today, Manager" width="100%">
      <br /><strong>Today, Manager</strong>
    </td>
  </tr>
  <tr>
    <td width="33%">
      <img src="docs/assets/screens/sales-chart.webp" alt="Sales Chart" width="100%">
      <br /><strong>Sales Chart</strong>
    </td>
    <td width="33%">
      <img src="docs/assets/screens/team.webp" alt="Team" width="100%">
      <br /><strong>Team</strong>
    </td>
    <td width="33%">
      <img src="docs/assets/screens/bookings.webp" alt="Bookings" width="100%">
      <br /><strong>Bookings</strong>
    </td>
  </tr>
  <tr>
    <td width="33%">
      <img src="docs/assets/screens/case.webp" alt="Case Page" width="100%">
      <br /><strong>Case Page</strong>
    </td>
    <td width="33%">
      <img src="docs/assets/screens/proposal.webp" alt="Mortar AI Proposal" width="100%">
      <br /><strong>Mortar AI Proposal</strong>
    </td>
    <td width="33%">
      <img src="docs/assets/screens/legal.webp" alt="Legal" width="100%">
      <br /><strong>Legal</strong>
    </td>
  </tr>
  <tr>
    <td width="33%">
      <img src="docs/assets/screens/forecast.webp" alt="Forecast" width="100%">
      <br /><strong>Forecast</strong>
    </td>
    <td width="33%">
      <img src="docs/assets/screens/import.webp" alt="Add Bookings" width="100%">
      <br /><strong>Add Bookings</strong>
    </td>
    <td width="33%">
      <img src="docs/assets/screens/settings.webp" alt="Settings" width="100%">
      <br /><strong>Settings</strong>
    </td>
  </tr>
</table>

## How It Works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/diagrams/booking-journey-dark.svg" />
    <img src="docs/assets/diagrams/booking-journey-light.svg" alt="A booking from deposit to signed SPA, by desk: Sales Admin records the booking, Loan Admin files and chases the loan applications, the bank decides, and Legal Admin sets the SPA appointment until the buyer signs." width="100%" />
  </picture>
</p>

| Persona     | Works on | Job                                           |
| ----------- | -------- | --------------------------------------------- |
| Sales Admin | `/chase` | Works the Today queue of stuck bookings       |
| Loan Admin  | `/chase` | Tracks loan and banker status                 |
| Legal Admin | `/chase` | Works the queue of unsigned SPAs              |
| Manager     | `/chase` | Decides the overdue cases and sees every desk |

- **Today** puts stalled bookings first, each with its next step.
- **Sales Chart** shows every unit by booking state, as a 3D showhouse model or a grid.
- **Forecast** counts each booking at the conversion rate of its stage, never at face value.
- **Email intake** records a client's email on its booking by itself, from known senders only, and Mortar AI proposes the update.
- **WhatsApp agent** answers which papers a booking still needs, in the group, and files the ones the buyer sends. It runs on its own machine: [setup](agent/README.md), [runbook](docs/operations/agent-runbook.md).
- **Mortar AI** reads each message and proposes an update. Nothing is recorded until a person confirms it.
- **Mortar AI** is where each person lands after sign-in: their queue, a chat and past chats. One switch opens the dashboard.
- **Ask Mortar AI** answers from the case data and can propose a change, such as a task. It runs only when the person who asked clicks Approve.
- **Slack** has a Mortar bot that answers the team's questions, and asks for the same approval before any change.
- **AI agents** such as Claude Code connect through a read-only MCP door: copy one line, sign in to Mortar, click Allow. The agent sees what that person sees.

Each screen is described in the [user guide](docs/USER-GUIDE.md).

## Architecture

One Bun process on Render serves the React app and the API. `@mortar/core` holds the rules both sides share, and case history lives in Postgres.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/diagrams/system-overview-dark.svg" />
    <img src="docs/assets/diagrams/system-overview-light.svg" alt="Mortar system overview: the React app in the browser reaches one Bun server on Render, which checks the signed session, scopes every read, stores case data in PostgreSQL, and calls TypeSafe Jev and Google Gemini for Mortar AI." width="100%" />
  </picture>
</p>

| Layer    | Choice                                                   |
| -------- | -------------------------------------------------------- |
| Frontend | React 19, Vite 6, Tailwind CSS 4, shadcn/ui, three.js    |
| Backend  | Bun 1.4.2 HTTP server, Postgres                          |
| Shared   | `@mortar/core` (domain rules), `@mortar/jev` (AI client) |
| AI       | Jev through TypeSafe, and Google Gemini                  |
| Doors    | Email intake, a Slack bot, and MCP with OAuth sign-in    |
| Hosting  | Render, deployed from `main` once CI passes              |

More in [docs/architecture](docs/architecture/README.md).

## Getting Started

1. Clone and install: `git clone https://github.com/TolongLabs/Mortar.git && cd Mortar && bun install`.
2. Start Postgres 17, copy `.env.example` to `.env`, and set `DATABASE_URL`.
3. Run `bun run dev` (frontend `:5173`, API `:8787`).
4. Sign in as **Robert Khoo · Manager** at `/sign-in` and click **Add Demo Data** on `/settings`.
5. Run `bun run verify` before opening a pull request.

Details are in [Getting Started](docs/GETTING-STARTED.md) and [Development](docs/DEVELOPMENT.md).

## Documentation

Start at the [docs map](docs/README.md). To contribute, read [Contributing](.github/CONTRIBUTING.md); coding agents start at [AGENTS.md](AGENTS.md).

## Team

<p align="center">
  <a href="https://github.com/AlaskanTuna"><img src="docs/assets/team/AlaskanTuna.png" width="72" alt="AlaskanTuna"></a>
  <a href="https://github.com/Andersonnn7788"><img src="docs/assets/team/Andersonnn7788.png" width="72" alt="Andersonnn7788"></a>
  <a href="https://github.com/DrxgClanPC"><img src="docs/assets/team/DrxgClanPC.png" width="72" alt="DrxgClanPC"></a>
  <a href="https://github.com/chaosiris"><img src="docs/assets/team/chaosiris.png" width="72" alt="chaosiris"></a>
</p>

## License

Source-available under the [TolongLabs Proprietary Source-Available Licence 1.0](LICENSE). Thanks to Kabel and Chin Hin Group for the challenge, and to everyone who answered the practitioner survey.

[TypeScript-badge]: https://img.shields.io/badge/TypeScript_Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[React-badge]: https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[React-url]: https://react.dev/
[Bun-badge]: https://img.shields.io/badge/Bun_1.4.2-000000?style=for-the-badge&logo=bun&logoColor=white
[Bun-url]: https://bun.sh/
[Tailwind-badge]: https://img.shields.io/badge/Tailwind_CSS_4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white
[Tailwind-url]: https://tailwindcss.com/
[Licence-badge]: https://img.shields.io/badge/Licence-Source_Available-555555?style=for-the-badge
