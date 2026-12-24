/**
 * How the Radix overlays arrive and leave (docs/DESIGN.md, Component Patterns).
 * Each duration sits under the same state as its `animate-in` or `animate-out`,
 * whose own 150 ms wins over a plain `duration-*`.
 */
const ARRIVE =
  'motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:[animation-timing-function:var(--ease-v2-out)]'
const LEAVE =
  'motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:[animation-timing-function:var(--ease-v2-in)]'
const FADE = 'motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=closed]:fade-out-0'

/** Menus, popovers and selects. `--menu-from` sets the starting scale, 98% unless a menu says otherwise. */
export const MENU_MOTION = `${ARRIVE} ${LEAVE} ${FADE} motion-safe:data-[state=open]:[animation-duration:var(--motion-base)] motion-safe:data-[state=closed]:[animation-duration:var(--motion-fast)] motion-safe:data-[state=open]:zoom-in-[var(--menu-from,0.98)] motion-safe:data-[state=closed]:zoom-out-[var(--menu-from,0.98)]`

/** The scrim under a modal or drawer: it settles 40 ms after the panel lands and clears 40 ms after it starts to leave. */
export const SCRIM_MOTION = `${ARRIVE} ${LEAVE} ${FADE} motion-safe:data-[state=open]:[animation-duration:calc(var(--motion-slow)+40ms)] motion-safe:data-[state=closed]:[animation-duration:160ms] motion-safe:data-[state=closed]:[animation-delay:40ms]`

/** A panel in the middle of the screen. */
export const MODAL_MOTION = `${ARRIVE} ${LEAVE} ${FADE} motion-safe:data-[state=open]:[animation-duration:var(--motion-slow)] motion-safe:data-[state=closed]:[animation-duration:var(--motion-fast)] motion-safe:data-[state=open]:slide-in-from-bottom-2 motion-safe:data-[state=closed]:slide-out-to-bottom-2 motion-safe:data-[state=open]:zoom-in-[0.98] motion-safe:data-[state=closed]:zoom-out-[0.98]`

/** A panel on an edge of the screen. Add the edge it slides from. */
export const DRAWER_MOTION = `${ARRIVE} ${LEAVE} motion-safe:data-[state=open]:[animation-duration:var(--motion-slow)] motion-safe:data-[state=closed]:[animation-duration:calc(var(--motion-slow)*0.7)]`
