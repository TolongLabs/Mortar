# Provisioning checklist

Every outside service Mortar depends on and who holds it. State only what the repository shows; where no name is in the repo, the holder is the owner.

Contents:

1.  [Services](#services)
1.  [Completion checks](#completion-checks)

## Services

| Service           | What it is for                                                                                                                                         | Plan or region shown in the repo                                                                                   | Who holds it      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | ----------------- |
| GitHub            | Hosts `TolongLabs/Mortar`; the ruleset refuses direct pushes to `main`, so every change arrives via pull request                                       | Organization `TolongLabs`, repository `Mortar`, branch `main` (`.github/CONTRIBUTING.md`)                          | Held by the owner |
| GitHub Actions    | Runs `CI` (Gitleaks scan, `bun run verify`, build, PR header), weekly `Audit`, scheduled `Uptime` (`uptime.yml`), release maintenance and issue triage | No deploy key in GitHub; Render waits for `CI` checks instead (`docs/architecture/deploy-ci.md`)                   | Held by the owner |
| Render            | Runs the live demo as web service `mortar-server` from the root `Dockerfile`; auto-deploys `main` after `CI`                                           | Singapore region; health check `GET /api/health`; build filter ignores `docs/**` (`docs/operations/deployment.md`) | Held by the owner |
| Render GitHub App | Gives Render push and check access to the repository so green merges deploy                                                                            | TolongLabs organization app listing `Mortar` under repository access (`docs/operations/deployment.md`)             | Held by the owner |
| Neon              | Hosts Postgres for production (production branch) and the team test project (`mortar-test`)                                                            | Postgres 17; production next to Render in Singapore (`docs/operations/deployment.md`, `docs/DEVELOPMENT.md`)       | Held by the owner |
| Google Gemini     | Powers Ask Mortar AI (`POST /api/assistant`) via `GEMINI_API_KEY`, model `gemini-3.5-flash-lite` by default                                            | Free tier: Google may use prompts for product improvement, so simulated demo data only (`.env.example`)            | Held by the owner |
| TypeSafe          | Serves live Jev classification via `TYPESAFE_API_KEY`; without it Jev runs from cached answers                                                         | No plan or region in the repo                                                                                      | Held by the owner |
| Live demo URL     | The address the docs check after a deploy                                                                                                              | `https://mortar-d18f.onrender.com` (Render default subdomain; no custom domain in the repo)                        | Held by the owner |

A local Jev model proxy (`JEV_PROXY_URL`, `JEV_PROXY_KEY`, `JEV_PROXY_MODEL`) is a developer-machine option for running Jev without a TypeSafe key; it is not a hosted dependency (`.env.example`). There is no third-party log drain or error tracker configured in this repository; scheduled uptime checks run via `.github/workflows/uptime.yml` (`docs/operations/monitoring.md`).

## Completion checks

| Service           | Mark done when                                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub            | `TolongLabs/Mortar` exists, the `main` ruleset accepts pull requests only, and `CI` is green on `main`.                                             |
| GitHub Actions    | `CI`, `Audit`, `Uptime`, `Release`, `PR header` and issue workflows run from `.github/workflows/` with no production credential in any job.         |
| Render            | Service `mortar-server` builds the root `Dockerfile`, serves `/api/health` with `ok: true`, and reports the latest `main` SHA in `commit`.          |
| Render GitHub App | `Mortar` is listed under the app's repository access and a green merge to `main` triggers a deploy within minutes.                                  |
| Neon              | The production branch answers `/api/health` (`db: true`) and the `mortar-test` project is reachable from `TEST_DATABASE_URL` for integration tests. |
| Google Gemini     | `/api/health` reports `assistant: true` and one Ask Mortar AI question answers without falling back to scripted answers.                            |
| TypeSafe          | `/api/health` reports `jev: true`; otherwise confirm the Settings System Status reads `Missing` and cached answers still serve.                     |
| Live demo URL     | `curl -sS https://mortar-d18f.onrender.com/api/health` returns `200` with `ok: true` and the expected `commit`.                                     |
