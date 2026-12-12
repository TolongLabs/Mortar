import { gsap } from 'gsap'
import { blurIn, itemIn, openMask, towerCard, type SplitCollector } from './splits'

export function buildHero(root: HTMLElement, splits: SplitCollector, isDesktop: boolean) {
  const heading = root.querySelector('[data-hero] h1')
  const lead = root.querySelector('[data-hero-lead]')
  const intro = gsap.timeline({ paused: true, defaults: { ease: 'back.out(1.3)' } })
  // The card grows into the photo, so wait until the photo can paint (at most 500 ms).
  const photo = root.querySelector<HTMLImageElement>('[data-hero-media-wrap] img')
  const ready = photo && !photo.complete ? photo.decode().catch(() => undefined) : Promise.resolve()
  void Promise.race([ready, new Promise((resolve) => setTimeout(resolve, 500))]).then(() => {
    if (intro.parent) intro.play()
  })
  intro.fromTo(
    '[data-hero-media-wrap]',
    // Start as a small card around the tower: it stands in the right third on wide screens and low centre on tall ones.
    { clipPath: window.matchMedia('(min-width: 768px)').matches ? towerCard : 'inset(34% 22% 6% 22% round 40px)' },
    openMask(40),
    0
  )
  if (heading) intro.from(splits.words(heading), { ...blurIn, duration: 0.7, stagger: 0.03 }, 0.65)
  if (lead) intro.from(splits.lines(lead), { ...blurIn, duration: 0.6, stagger: 0.1 }, 0.85)
  intro.from('[data-hero-item], [data-hero-chip]', { ...itemIn, stagger: 0.08 }, 1.15)

  if (!isDesktop) return
  const halves = Array.from(root.querySelectorAll('[data-statement-half]'))
  const words = halves.flatMap((half) => Array.from(half.querySelectorAll<HTMLElement>('[data-statement-word]')))
  const scrub = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: '[data-hero-room]', start: 'top top', end: 'bottom bottom', scrub: 0.4 }
  })
  scrub
    .fromTo('[data-hero-media]', { scale: 1 }, { scale: 1.35, duration: 60 }, 0)
    .to('[data-hero-overlay]', { opacity: 0.55, duration: 60 }, 0)
    .to('[data-hero-claim], [data-hero-chips]', { opacity: 0, duration: 35 }, 0)
    .fromTo('[data-hero-statement]', { opacity: 0 }, { opacity: 1, duration: 8 }, 32)
    .from(words, { ...blurIn, duration: 16, stagger: 1, ease: 'none' }, 38)
    .to(halves[0], { xPercent: -80, rotateY: -35, opacity: 0, duration: 14, transformPerspective: 1200 }, 86)
    .to(halves[1], { xPercent: 80, rotateY: 35, opacity: 0, duration: 14, transformPerspective: 1200 }, 86)
    .to('[data-hero-statement]', { opacity: 0, duration: 4 }, 96)
}
