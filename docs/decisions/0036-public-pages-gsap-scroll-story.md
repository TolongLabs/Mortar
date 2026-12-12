# 0036. The public pages use v2 tokens and Inter, and the landing alone runs a lazily loaded GSAP scroll story with Lenis

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Issue #437 calls for a landing story that shows a booking move from a stall to a signed SPA. A separate Perch-era palette and type scale make public routes harder to keep consistent with the app. The design research finds that comparable software sites use native scrolling and sticky stages to tell a story without taking over document navigation. Issue #446 asks for a heavier, smoother feel on the landing: a cinematic intro, scroll rooms at the top, and a calm readable close.

## Decision

The landing (`/`), FAQ (`/faq`) and sign-in (`/sign-in`) use v2 Soft Ledger tokens, Inter for text and Geist Mono for codes. The landing alone dynamically imports GSAP 3.15.1 with ScrollTrigger and SplitText, and Lenis 1.3.30 for smooth scroll, after idle. The import is skipped under reduced motion, and the gate stays unchanged: no `matchMedia`, or reduced motion, means no GSAP and no Lenis. Lenis runs on `/` only, on desktop only, with `duration: 0.8`, expo-out easing, `autoRaf: false` driven by `gsap.ticker` with `lagSmoothing(0)`, `anchors: true`, and `lenis.on('scroll', ScrollTrigger.update)`. Touch keeps native scrolling, which is the Lenis default. The desktop hero and story use CSS sticky rooms that scrub with `scrub: 0.4`; below 900 px there are no pins, only one-shot reveals. Cleanup destroys Lenis, reverts the SplitText splits, and reverts every timeline.

## Consequences

- The public routes share the app's type scale, surfaces and controls. Public-specific palette tokens and the separate public type scale leave the design system.
- GSAP, SplitText and Lenis add weight after first paint on the landing. FAQ, sign-in and app routes never download them, because only the lazy landing motion chunk imports them and a scope test keeps `gsap` and `lenis` inside `components/landing/motion/`.
- Reduced motion uses the finished hero and stacked story panels immediately, with no GSAP or Lenis request and instant anchor jumps. On desktop, Lenis `anchors: true` keeps anchor links working.
- The hero photo push-in and the desk avatar parallax are the named parallax exceptions, each under 20 percent drift. The h1 is painted at first paint; the intro hides words only from JS after hydration.
- GSAP uses the GreenSock standard no-charge licence, which is outside the OSI-approved licences. Its terms are acceptable for this prototype. Lenis is MIT.

## Alternatives

| Option                        | Why Not                                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| Native Scroll Only            | The heavy, smooth feel the owner asked for on #446 comes from Lenis synced to ScrollTrigger. |
| framer-motion Only            | ScrollTrigger groups the reversible room timelines and desktop scrub.                        |
| CSS `animation-timeline` Only | The case, tower and stage track need coordinated beats across viewports.                     |
| fal Hero Video                | A WebP and AVIF still keeps first paint lighter and follows the product's image policy.      |

## References

- #437 covers public-page art direction, scroll research and motion.
- #446 covers the motion-led landing rebuild.
- [Landing And Sign-In Revamp](/.claude/specs/landing-auth-revamp.md)
- [Mortar Design Specification](/docs/DESIGN.md#public-pages)
- [GreenSock Standard Licence](https://gsap.com/standard-license/)
