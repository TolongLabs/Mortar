# Finals Day Runbook

How the team prepares, protects and, if needed, rolls back the live demo for the finals pitch on 15 December 2026. The pitch runs from the live site, `https://mortar-d18f.onrender.com`, so the build presented is the build last rehearsed. The words, beats and fallbacks on stage are in the [pitch script](/docs/demo/final/pitch-script.md).

Contents:

1.  [Roles](#roles)
1.  [The Day Before](#the-day-before)
1.  [Reset](#reset)
1.  [Protect](#protect)
1.  [Warm Up](#warm-up)
1.  [Roll Back](#roll-back)
1.  [Fallbacks](#fallbacks)
1.  [Read-Only Checks](#read-only-checks)
1.  [Rehearsals](#rehearsals)

## Roles

| Role      | Owns                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------ |
| Presenter | Every spoken line; faces the room                                                                |
| Driver    | The laptop, in silence; the [Input Card](/docs/demo/final/input-card.md)                         |
| Timer     | The clock and the fallbacks; signals 6:00, 13:00 and 17:00; holds this page open during the slot |

## The Day Before

1.  **The last merge.** Nothing merges to `main` after the last full run. If something must, run the smoke path and one more full run after it deploys.
1.  **Wait for the deploy.** `GET /api/health` returns the commit Render is serving. It must equal the last commit on `main` that touches code (a docs-only merge does not deploy).

    ```sh
    curl -sS https://mortar-d18f.onrender.com/api/health
    git log -1 --format=%H origin/main
    ```

1.  **Smoke path.** Run the full smoke path against the live site. It resets the demo data first and again at the end.

    ```sh
    node scripts/demo/smoke.mjs https://mortar-d18f.onrender.com --full
    ```

1.  **A full timed run** of the script, on the live site.
1.  **Record the commit** that `/api/health` reports on #269. That commit is the rollback target.

## Reset

As Manager: Settings, Delete Demo Data, then Add Demo Data. Delete first: Add does nothing while demo rows exist. Details: [Demo data](demo-data.md#resetting-the-live-demo-before-a-presentation).

## Protect

At least one hour before the slot, the lead sets `MORTAR_DEMO_RESET=off` on Render, so no visitor can delete the demo data. Only the lead changes a Render environment variable.

- The change restarts the service. Wait until `/api/health` answers again.
- With `MORTAR_DEMO_RESET=off`, the agent endpoint stays off until `MORTAR_MCP_PROFILE` is set ([Environments](environments.md)). If beat 6 runs, the lead sets `MORTAR_MCP_PROFILE=manager` in the same change.
- With resets off, the smoke path can no longer write. Run it read-only:

  ```sh
  node scripts/demo/smoke.mjs https://mortar-d18f.onrender.com --check
  ```

- After the slot, the lead sets `MORTAR_DEMO_RESET` back.

## Warm Up

In the 10 minutes before the slot, on the presenting laptop:

1.  Open the live site and sign in as `sales-nurul-aina`, `legal-admin` and `manager` once each.
1.  As Manager, ask Ask Mortar AI one question. An answer tagged Counted From Your Bookings means the AI is down: the presenter uses the fallback line.
1.  As Manager, open `/sales-chart` and walk into unit A-23A-02 once. The first walk-in pauses for about two seconds.
1.  Check BK-9001's payslip request is still waiting for review, and BK-9006 has no SPA appointment.

## Roll Back

When a merge breaks the demo and there is no time to fix it, redeploy the recorded commit. The lead runs it, from the Render CLI on the Mortar workspace, with `ROLLBACK_SHA` the commit recorded on #269:

```sh
render deploys create srv-daskfqnpn0mc738qj1bg --commit "$ROLLBACK_SHA" --wait
```

Then check `/api/health` reports the recorded commit, and run the smoke path (`--check` when resets are off). A rollback redeploys code only; the demo data stays as it is. For a regression found with time to spare, revert the pull request instead ([Deployment](deployment.md#rolling-back)).

## Fallbacks

| When                              | Driver does                                                         | Presenter says                                                                                |
| --------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| The site is slow                  | Wait 10 seconds, reload once, then switch to the deck's screenshots | "The demo server sleeps when idle; while it wakes, here is the same screen."                  |
| Ask Mortar AI fails               | Leave the counted answer on screen                                  | "The AI is busy, so Mortar answered from counts of the same bookings. It never makes one up." |
| The pasted reply gets no proposal | Record An Update: Documents Received, Payslip, Apex Bank            | "When the AI is down, staff record the update by hand."                                       |
| The 3D view is blank              | Click Grid                                                          | "Same units, same states, as a grid."                                                         |
| The agent client fails            | Close it and return to the deck                                     | Nothing about beat 6; go to the next slide                                                    |
| The site does not load at all     | Open the deck's PDF and its screenshots                             | The script's lines, over the screenshots                                                      |

## Read-Only Checks

Anyone on the team may run these; none changes the live service. The live service is `mortar-server`, service ID `srv-daskfqnpn0mc738qj1bg`, in the Mortar workspace on Render. The Render calls read `RENDER_API_KEY` from your shell; never write the key into a file, an issue or a pull request.

```sh
curl -sS https://mortar-d18f.onrender.com/api/health
curl -sS -H "Authorization: Bearer $RENDER_API_KEY" "https://api.render.com/v1/services/srv-daskfqnpn0mc738qj1bg/deploys?limit=5"
curl -sS -H "Authorization: Bearer $RENDER_API_KEY" "https://api.render.com/v1/logs?ownerId=tea-dasjmv59fdbs73doq24g&resource=srv-daskfqnpn0mc738qj1bg&limit=100"
```

## Rehearsals

Before the first rehearsal, on a laptop with a real GPU (30 seconds): open the live site as `sales-nurul-aina`, Sales Chart, walk into unit A-12-03, then a second unit, and say whether anything looks frozen. The first walk-in pauses about 2 seconds, so visit it once before the run. Record the answer on #258.

Three timed full runs on the live site, one of them on a phone hotspot. After each, write on #269: the time, what broke, and the commit `/api/health` reported.
