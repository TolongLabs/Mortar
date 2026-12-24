# Review

How to review a Mortar change. A reviewer reads this before any other standard, and it wins over a general code smell.

Contents:

1.  [What Important means here](#what-important-means-here)
1.  [Cap the nits](#cap-the-nits)
1.  [Do not report](#do-not-report)
1.  [Evidence and the summary](#evidence-and-the-summary)

## What Important means here

A finding is **Important** only when the diff can cause one of these. Name which one.

- **A buyer-data leak:** it breaks an invariant in `docs/agents/invariants.md`, such as real buyer names, IC numbers, phone numbers or financial statements in code, fixtures, screenshots, logs or issues; server keys (`GEMINI_API_KEY`, `TYPESAFE_API_KEY`, `DATABASE_URL`) in a `VITE_*` variable or sent to the browser; an IC or phone number in the closed-bookings export (`frontend/src/components/bookings/closedExport.ts`); unmasked buyer details in `GET /api/snapshot` or `POST /api/bookings/import` (`withMaskedContact`); or real data sent to Ask MortarAI on Gemini's free tier.
- **Access wider than the session and confirmed case data allow:** a protected route failing open without the signed `mortar_session` cookie, `X-Mortar-Profile` overriding the session instead of returning 409 on mismatch, or access derived from an AI suggestion or a law firm's name instead of `scopeSnapshot`, `canAccessBooking` and `currentCaseAssignee`.
- **An AI output that becomes a confirmed record with no person confirming it:** Mortar AI or Jev writing a confirmed event or status change directly without human confirmation, or document AI backup (`askDocumentAi`) reaching `decide()` without `ai: true` to keep it at a proposal.
- **A figure shown to a manager that its evidence does not support:** a forecast, count or cash number computed from unconfirmed events, post-cutoff history, missing-history zeros or placeholder assumptions instead of `forecastInsights()`.
- **A lost or wrong booking event:** a race on a booking update, application submission, proposal review, task close-out or import without the per-booking or advisory lock, an out-of-order or duplicate event, or an event created past `REFERENCE_DATE`.
- **Delete Demo Data touching a visitor-created booking:** `deleteDemoData` removing a visitor-created booking or any record attached to one, saved Mortar AI threads apart: it clears every one. An exact `includeAdded: true`, from the Manager's tick box or `db:reset --include-added`, is the one exception.
- **A check that cannot fail:** a new or changed test, lint rule, hook or gate that still passes when the mistake it guards against is planted.
- **A broken layout:** a screen that breaks the clean, minimal layout in `docs/DESIGN.md`, such as a second coral button in one view, extra captions or labels, a new sidebar item with no design entry, or a separate layout per role.
- **Needless code:** a fallback that hides a failure, an abstraction or error path nothing needs yet, a second helper for one job, a test that pins wording, a check on a check, or far more code than the task needs. Say what to cut.

A missing part of the spec counts as Important when it is one of these, or when the issue's pass rule cannot be met without it.

## Cap the nits

- Tag every finding **Important**, **Nit** or **Pre-existing**. A problem the diff did not introduce is Pre-existing, whatever its size.
- A code smell, a name and the shape of a test or a helper are Nits, unless one is Needless code.
- Report at most 3 Nits per axis, the ones most worth fixing, then say how many more were left out.

## Do not report

- What `bun run check` already checks: lint, formatting, house style, types and tests.
- A name, file name or wording that differs from the plan while the behaviour matches it.
- Generated files: `bun.lock` and `CHANGELOG.md`.

## Evidence and the summary

- Give every finding a `file:line` and quote the line. A claim about behaviour names the path through the code or a command that shows it. Never infer a bug from a name alone.
- Open the report with the count, such as "1 Important, 2 Nits, 0 Pre-existing". When there is nothing to fix, say "Nothing to fix" first.
