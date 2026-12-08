---
paths:
  - 'package.json'
  - '**/package.json'
  - 'bun.lock'
  - 'bunfig.toml'
  - '.github/**'
  - 'Dockerfile'
---

# Supply chain and CI

These rules govern dependencies, `bun.lock`, `.github/` workflows, and container builds.

Contents:

1.  [Dependencies and lockfile](#dependencies-and-lockfile)
1.  [GitHub Actions and container builds](#github-actions-and-container-builds)

## Dependencies and lockfile

- **Keep `bun.lock` on the pinned Bun version.** `package.json` sets `"packageManager": "bun@1.3.14"`. Always run `bun install` and `bun add` with that exact version: a newer Bun writes a lockfile version that the pinned Bun in `.github/workflows/ci.yml` and `Dockerfile` cannot read.
- **Never loosen `--frozen-lockfile`.** `.github/workflows/ci.yml` and `Dockerfile` both install with `bun install --frozen-lockfile`. Commit `bun.lock` alongside every `package.json` dependency change, and never propose deleting `bun.lock` to fix an install.
- **Keep the three-day release cooldown in `bunfig.toml`.** `minimumReleaseAge = 259200` holds back package versions younger than three days so newly published malicious releases are not installed automatically.
- **Resolve advisories with root `overrides` in `package.json`.** Fix transitive dependency advisories by adding or bumping versions in the root `overrides` block in `package.json` rather than loosening `scripts/audit.ts` or pinning unrelated workspace dependencies.
- **Audit gate and ignore list (`scripts/audit.ts`).** `bun run audit` runs `bun audit --json` and exits non-zero on any `high` or `critical` advisory not in `IGNORED`, and also fails if an `IGNORED` advisory is no longer reported so stale ignores are removed. Each `IGNORED` entry names `id`, `reason`, and `issue`. `.github/workflows/ci.yml` runs `bun run audit` on pull requests (so new advisories do not hold back urgent deploys of `main`), while `.github/workflows/audit.yml` runs `bun run audit` weekly on `main`. Because the advisory database changes outside the repo, check `git diff --name-only origin/main -- package.json bun.lock` before assuming a branch caused an audit failure.

## GitHub Actions and container builds

- **Pin every action to a full commit SHA.** All `uses:` entries in `.github/workflows/` (`ci.yml`, `audit.yml`, `pr-header.yml`, `release.yml`) are pinned to a 40-character commit SHA with a `# vX.Y.Z` comment, use minimal `permissions:`, and set `persist-credentials: false` on `actions/checkout`. Add any new action SHA-pinned from the start.
- **Verify downloaded CI binaries by SHA-256.** `.github/workflows/ci.yml` downloads Gitleaks `8.30.1`, verifies its SHA-256 checksum, and scans the commit range against `.gitleaks.toml`.
- **Dependabot updates (`.github/dependabot.yml`).** Monthly grouped pull requests cover `bun` (minor/patch) and `github-actions`, with `rebase-strategy: disabled` (`@dependabot rebase` on demand). Follow `.github/CONTRIBUTING.md#dependabot-pull-requests` before merging.
- **Keep runtime secrets out of GitHub Actions and `Dockerfile`.** Runtime credentials (`DATABASE_URL`, `TYPESAFE_API_KEY`, `GEMINI_API_KEY`) live in Render's Environment tab (`docs/architecture/deploy-ci.md`). `ci.yml` uses only `GITHUB_TOKEN` (`GH_TOKEN`) and a throwaway `postgres:17` service container (`TEST_DATABASE_URL`). `Dockerfile` uses `oven/bun:1.3.14-alpine` with `ENV HUSKY=0` and copies only `package.json`, `bun.lock`, `node_modules`, `packages/`, `server/`, and `frontend/dist`.
- **Known gaps (state honestly):** no SAST scanner runs in CI, and no container vulnerability scan runs on the built Docker image.
