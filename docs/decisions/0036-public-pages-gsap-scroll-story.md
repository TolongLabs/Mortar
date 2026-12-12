# 0036. The public pages use v2 tokens and Inter, and the landing alone runs a lazily loaded GSAP scroll story with no smooth-scroll library

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Issue #437 calls for a landing story that shows a booking move from a stall to a signed SPA. A separate Perch-era palette and type scale make public routes harder to keep consistent with the app. The design research finds that comparable software sites use native scrolling and sticky stages to tell a story without taking over document navigation.

## Decision

The landing (`/`), FAQ (`/faq`) and sign-in (`/sign-in`) use v2 Soft Ledger tokens, Inter for text and Geist Mono for codes. The landing alone dynamically imports GSAP 3.15.1 with ScrollTrigger after idle, and skips the import under reduced motion. The desktop story uses CSS sticky positioning and scrubs with native scroll, with no smooth-scroll engine.

## Consequences

- The public routes share the app's type scale, surfaces and controls. Public-specific palette tokens and the separate public type scale leave the design system.
- GSAP adds about 45 KB gzip after first paint on the landing. FAQ, sign-in and app routes never download it.
- Reduced motion uses the finished hero and stacked story panels immediately. Native scrolling preserves anchors, keyboard paging and find-in-page.
- The hero image drift on exit is the only parallax. The hero intro uses CSS so the first frame can paint before the motion module loads.
- GSAP uses the GreenSock standard no-charge licence, which is outside the OSI-approved licences. Its terms are acceptable for this prototype.

## Alternatives

| Option                        | Why Not                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------ |
| GSAP With Lenis               | A smooth-scroll layer interferes with native navigation and CSS sticky.        |
| framer-motion Only            | ScrollTrigger groups the reversible act timeline and desktop scrub.            |
| CSS `animation-timeline` Only | The case, tower and stage track need coordinated beats across viewports.       |
| fal Hero Video                | A WebP still keeps first paint lighter and follows the product's image policy. |

## References

- #437 covers public-page art direction, scroll research and motion.
- [Landing And Sign-In Revamp](/.claude/specs/landing-auth-revamp.md)
- [Mortar Design Specification](/docs/DESIGN.md#public-pages)
- [GreenSock Standard Licence](https://gsap.com/standard-license/)
