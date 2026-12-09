# 0031. The walk-in prepares the room hidden and shows it only when it can draw without a stall

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Entering a unit used to freeze the Sales Chart twice for about a second each: three.js linked about 25 shader programs at the first draw, built the environment map (one filter program alone links for about 0.6 s on an Intel iGPU) and uploaded five textures in the same frame. The interior's programs were freed on exit, so the next unit froze again, and the two lights per room changed the key of every lit program in the tower. The owner wants one slow, smooth walk of about four seconds.

## Decision

The camera moves from the click, driven from the tower chunk, while the interior mounts hidden; the room's programs are linked in parallel under the final lights with `compileAsync`, its textures are uploaded one per frame, its shadow pass runs once out of view, and only then is the room shown and the unit's box collapsed in the same commit. The environment map is built inside that hidden phase, after its own programs are linked early through three's private `PMREMGenerator` fields; if those fields are missing it is built the old way, late but identical.

## Consequences

- No frame gap above 100 ms from the first moving frame to the settled pose on the measured Intel iGPU, for a first and a second unit.
- The camera is never frozen waiting for the room: the clock slows to a creep before the reveal point (`HOLD_MS`) and the walk is stretched, not cut, on a slow machine; after a late reveal it catches up at up to 1.3 times the pace.
- The shadow map is drawn once at the reveal and reused while the camera walks in, then redraws every frame again.
- The environment warm-up depends on private fields of the pinned three.js version and needs a look when three is upgraded.
- Swapping Bare and Renovated prepares the new room behind the old one and swaps them in one commit.
- Nothing is warmed at idle and the phone tier takes the same path with its lighter assets.

## Alternatives

| Option                                              | Why not                                                                                                           |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `checkShaderErrors = false` around heavy draws      | The main thread stops waiting but the GPU still stalls, so the screen freezes while the frame counter looks fine. |
| Build the environment map at idle in the tower view | It adds a half second freeze to a view nobody asked to leave.                                                     |
| Ship a pre-filtered environment map as an asset     | Megabytes of download and a visibly different filter result.                                                      |
| Walk in through the plan's front door               | That door faces the corridor inside the tower, so the camera would fly through other units.                       |

## References

- #209: the slow, choppy walk-in and its measurements.
- [`frontend/src/components/sales-chart/interior/walkIn.ts`](/frontend/src/components/sales-chart/interior/walkIn.ts): path, clock and timing constants.
- [`docs/architecture/frontend.md`](/docs/architecture/frontend.md): how the walk-in is wired.
