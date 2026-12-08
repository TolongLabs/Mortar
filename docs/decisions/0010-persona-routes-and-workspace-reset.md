# 0010. Public pages stay outside the app shell, `PERSONA_PAGES` drives navigation and guards, and profile switching clears workspace state

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar serves public marketing pages (`/`, `/faq`), `/sign-in`, persona-scoped operational desks and shared case pages (`/bookings/:id`) from one React router. If the sidebar and URL route guard maintained separate page lists, a role could see a dead link or open a forbidden page, and switching profiles without resetting client state could show the previous profile's snapshot, notifications or Ask Mortar AI thread.

## Decision

`frontend/src/App.tsx` keeps `/`, `/faq` (inside `SiteShell` with `AppFooter`) and `/sign-in` outside `AppShell`, while `/app` redirects to the active persona's home route. One constant `PERSONA_PAGES` in `frontend/src/lib/persona.tsx` drives both `AppSidebar` (hoisting the active persona's home route first via `pagesForPersona`) and `PersonaRoute` (redirecting unauthorized paths with a toast). Switching profiles remounts `ProfileWorkspace` in `frontend/src/main.tsx` (`key={profile.id}`), clears Ask Mortar AI streams and isolates notifications per profile in `frontend/src/lib/notificationStore.ts`.

## Consequences

- Navigation visibility and client route guards cannot drift apart when pages are added or restricted.
- Public `/` and `/faq` never fetch `/api/snapshot` or mount operational shell chrome.
- Changing profiles guarantees a clean workspace with zero cross-profile state bleed in memory or notifications.
- New persona-scoped routes must be registered in canonical order in `PERSONA_PAGES` as well as in `App.tsx`.

## Alternatives

| Option                                       | Why not                                                                                            |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Make `/` the active operational desk         | Mixing public landing content and authenticated app chrome forces snapshot fetches on public hits. |
| Separate sidebar and guard route lists       | Independent lists drift over time and let staff click sidebar links that immediately redirect.     |
| Keep one shared `SnapshotProvider` on switch | Reusing cached client state across profile switches risks leaking the prior desk's records.        |

## References

- [`docs/agents/notes.md`](/docs/agents/notes.md): root routing, sidebar hoisting, `PERSONA_PAGES` and profile workspace reset.
- [`frontend/src/App.tsx`](/frontend/src/App.tsx): `SiteShell`, `HomeRedirect`, `AppShell` and `PersonaRoute` wiring.
- [`frontend/src/lib/persona.tsx`](/frontend/src/lib/persona.tsx): `PERSONAS`, `PERSONA_PAGES`, `pagesForPersona` and `canPersonaOpen`.
- [`frontend/src/components/layout/PersonaRoute.tsx`](/frontend/src/components/layout/PersonaRoute.tsx): route guard and redirect toast.
- [`frontend/src/main.tsx`](/frontend/src/main.tsx): `ProfileWorkspace` keyed by `profile.id`.
