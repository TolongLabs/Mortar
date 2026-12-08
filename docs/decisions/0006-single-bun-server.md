# 0006. One Bun server process serves both the API and the compiled frontend

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar runs on a single free Render web service (512 MB RAM, 0.1 CPU) backed by Neon PostgreSQL. Splitting the static SPA and the HTTP API onto separate hosts or behind an Nginx reverse proxy would add cross-origin configuration, cookie domain coordination and extra deployment units. Serving everything from one process keeps cookies same-origin and simplifies the container image.

## Decision

One Bun server process in `server/src/index.ts` handles all `/api/*` routes and serves the compiled React assets from `frontend/dist` via `server/src/static.ts`. Any non-API path that does not match a built static file falls back to `frontend/dist/index.html` with `no-cache` headers so client-side routing works directly.

## Consequences

- The browser and API share one origin, so the `HttpOnly` `mortar_session` cookie works without CORS configuration.
- `Dockerfile` packages one lightweight Alpine Bun runtime image with `server`, `packages` and `frontend/dist`.
- Vite's dev server still runs separately during local development (`bun run dev`), while production serves the built bundle from Bun.

## Alternatives

| Option                              | Why not                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Separate static host and API server | Cross-origin requests complicate `HttpOnly` session cookies and add a second deployment to coordinate. |
| Nginx reverse proxy in front of Bun | A separate proxy process adds container complexity and memory overhead on a 512 MB instance.           |

## References

- [`docs/TRD.md`](/docs/TRD.md): Single HTTP Server under Architecture And Components.
- [`server/src/index.ts`](/server/src/index.ts): `Bun.serve` wiring `app.fetch` and `staticHandler`.
- [`server/src/static.ts`](/server/src/static.ts): immutable `/assets/*` caching and SPA `index.html` fallback.
- [`Dockerfile`](/Dockerfile): single-container multi-stage build and production `CMD`.
