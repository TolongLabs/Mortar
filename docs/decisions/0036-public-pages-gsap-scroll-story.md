# 0036. The landing stands alone with its own look and a lazily loaded GSAP and Lenis scroll story, and the other public pages use v2 tokens

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

The landing has one job: to show a visitor, in one scroll, a booking moving from a stall to a signed SPA. The owner approved a design for it (#714) with its own typeface, full coral sections and scenes that move with the scroll. The app's calm grey cards and short motion are made for daily work and do not carry that story. The FAQ and sign-in lead into the app, so they need to look like it.

## Decision

The landing (`/`) stands outside `SiteShell` with its own bar, footer, thin scroll line, fixed palette and Manrope, and it alone imports GSAP (ScrollTrigger, SplitText) and Lenis, in one lazy chunk that is never requested under reduced motion. From 900 px the scroll drives pinned scenes; below 900 px nothing is pinned, blocks fade in once and touch scrolling stays native. The FAQ (`/faq`) and sign-in (`/sign-in`) use v2 Soft Ledger tokens, Inter and Geist Mono.

## Consequences

- `/` shows the landing to everyone, signed in or not, and looks the same in light and dark mode, so its photos and colours have one version.
- Lenis also runs below 900 px, for the bar's links and the round button's trip to the top; a wheel or a finger takes over from it.
- GSAP, SplitText and Lenis add weight on the landing only. A scope test keeps `gsap` and `lenis` inside `components/landing/motion/`.
- Every section is complete without motion, and reveals fade with opacity alone, so the Tab key and screen readers reach text that has not been scrolled to.
- GSAP uses the GreenSock standard no-charge licence, which is outside the OSI-approved licences. Its terms are acceptable for this prototype. Lenis is MIT.

## Alternatives

| Option                                | Why Not                                                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| v2 tokens and Inter on the landing    | The page read as another app screen, and the approved design needs its own type and coral sections.  |
| `SiteShell` around the landing        | The bar turns to glass, gives up its Sign In near the end, and the footer is part of the last scene. |
| Native scroll only                    | The smooth, heavy feel the owner asked for comes from Lenis synced to ScrollTrigger.                 |
| Pinned scenes on phones               | They fight the browser's own bars and a finger's momentum, and the approved phone design stacks.     |
| framer-motion or CSS scroll timelines | The scenes need one reversible timeline across several elements, which ScrollTrigger gives directly. |

## References

- #714: the landing design and its build.
- #437 and #446: the scroll research and the motion the owner asked for.
- [Mortar Design Specification](/docs/DESIGN.md#public-pages)
- [GreenSock Standard Licence](https://gsap.com/standard-license/)
