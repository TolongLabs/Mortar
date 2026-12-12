import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { blurIn, itemIn, openMask, towerCard, type SplitCollector } from './splits'

function rollProofFigure(element: HTMLElement, timeline: gsap.core.Timeline, start: number) {
  const value = element.dataset.proofFigure ?? element.textContent ?? ''
  const digits = Array.from(value, (digit) => {
    const place = document.createElement('span')
    place.textContent = digit
    place.dataset.roll = Array.from({ length: Number(digit) }, (_, index) => index).join('\n')
    return place
  })
  const restore = () => {
    element.textContent = value
  }
  element.replaceChildren(...digits)
  timeline.from(
    digits,
    {
      yPercent: (index: number) => Number(value[index]) * 100,
      duration: 0.9,
      stagger: 0.08,
      ease: 'expo.out',
      onComplete: restore
    },
    start
  )
  return restore
}

export function buildReveals(root: HTMLElement, splits: SplitCollector, isDesktop: boolean) {
  const cleanups: (() => void)[] = []

  root.querySelectorAll('[data-split="lines"]').forEach((element) => {
    if (element.hasAttribute('data-hero-lead')) return
    gsap.from(splits.lines(element), {
      ...blurIn,
      duration: 0.7,
      stagger: 0.1,
      ease: 'back.out(1.3)',
      scrollTrigger: { trigger: element, start: 'top 75%', once: true }
    })
  })

  const desks = root.querySelectorAll('[data-desk]')
  gsap.set(desks, { opacity: 0, y: itemIn.y, scale: itemIn.scale })
  ScrollTrigger.batch(desks, {
    start: 'top 75%',
    once: true,
    onEnter: (batch) => {
      const reveal = gsap.to(batch, { ...itemIn, opacity: 1, y: 0, scale: 1, stagger: 0.1 })
      cleanups.push(() => reveal.kill())
    }
  })
  if (isDesktop) {
    desks.forEach((desk) => {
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

  const proof = root.querySelector('[data-proof]')
  if (proof) {
    const timeline = gsap.timeline({ scrollTrigger: { trigger: proof, start: 'top 75%', once: true } })
    proof.querySelectorAll<HTMLElement>('[data-proof-figure]').forEach((figure, index) => {
      const start = index * 0.08
      timeline.from(figure.parentElement, { ...itemIn }, start)
      cleanups.push(rollProofFigure(figure, timeline, start))
    })
  }

  const close = root.querySelector('[data-close]')
  const closeHeading = close?.querySelector('[data-split="words"]')
  if (close && closeHeading) {
    const words = splits.words(closeHeading)
    const timeline = gsap.timeline({
      scrollTrigger: { trigger: close, start: 'top 75%', once: true }
    })
    const clipPath = isDesktop ? towerCard : 'inset(22% 24% 22% 24% round 40px)'
    timeline.fromTo('[data-close-media]', { clipPath }, openMask(28), 0)
    timeline.from(words, { ...blurIn, duration: 0.7, stagger: 0.03, ease: 'back.out(1.3)' }, 0.65)
    timeline.from('[data-close-action]', { ...itemIn }, 0.95)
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

  return () => cleanups.forEach((cleanup) => cleanup())
}
