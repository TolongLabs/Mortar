import { gsap } from 'gsap'
import { blurIn, itemIn, openMask, towerCard } from './splits'

export function buildReveals(root: HTMLElement, isDesktop: boolean) {
  root.querySelectorAll('[data-reveal]').forEach((group) => {
    gsap.from(group, {
      ...blurIn,
      scale: 1,
      duration: 0.6,
      ease: 'power2.out',
      scrollTrigger: { trigger: group, start: 'top 85%', once: true }
    })
  })

  if (isDesktop) {
    root.querySelectorAll('[data-desk]').forEach((desk) => {
      const avatar = desk.querySelector('img')
      if (avatar)
        gsap.fromTo(
          avatar,
          { yPercent: -4 },
          {
            yPercent: 4,
            ease: 'none',
            scrollTrigger: { trigger: desk, start: 'top bottom', end: 'bottom top', scrub: 0.4 }
          }
        )
    })
  }

  const close = root.querySelector('[data-close]')
  if (close) {
    const clipPath = isDesktop ? towerCard : 'inset(22% 24% 22% 24% round 28px)'
    gsap.fromTo(
      '[data-close-media]',
      { clipPath },
      {
        ...openMask(28),
        scrollTrigger: { trigger: close, start: 'top 85%', once: true }
      }
    )
  }

  const poster = root.ownerDocument.querySelector<HTMLElement>('[data-poster-word]')
  if (poster)
    gsap.from(poster, {
      ...itemIn,
      scrollTrigger: {
        trigger: poster,
        start: () =>
          `clamp(top ${Math.max(window.innerHeight * 0.75, window.innerHeight - poster.offsetHeight / 2)}px)`,
        once: true
      }
    })
}
