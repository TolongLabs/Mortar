import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { all, hold, one, SETTLE, vh, WORD_FROM, WORD_TO, type Splits } from './feel'

/** The windows light up floor by floor, then a coral circle fills the window behind the footer card. */
export function buildEnding(root: HTMLElement, splits: Splits) {
  const section = one(root, '[data-closing]')
  const footer = one(root, '[data-footer]')
  const [signed, sold] = all(section, '[data-close-line]').map((line) => splits.words(line))
  const lit = () => section.offsetHeight - window.innerHeight - footer.offsetHeight
  const bays = all(section, '[data-bay]')

  // The first half of the claim lands with the photo. The second waits for the last window.
  const land = gsap.timeline({
    scrollTrigger: {
      trigger: section,
      start: 'top 45%',
      toggleActions: 'play none none reverse'
    }
  })
  hold(land, signed, WORD_FROM, { ...WORD_TO, ...SETTLE }, 0)

  const night = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: section,
      start: 'top 30%',
      end: () => `top+=${lit() - vh(16)} top`,
      scrub: true,
      invalidateOnRefresh: true
    }
  })
  hold(night, '[data-lights]', { scale: 1.06, transformOrigin: '70% 60%' }, { scale: 1, duration: 100 }, 0)
  hold(night, '[data-dark]', { opacity: 0 }, { opacity: 1, duration: 30, ease: 'sine.inOut' }, 4)
  // Bays on one floor switch on close together, and the next floor waits a beat.
  let time = 34
  bays.forEach((bay, index) => {
    const floor = Number(bay.dataset.bay)
    if (index && floor !== Number(bays[index - 1].dataset.bay)) time += 3.2
    hold(night, bay, { autoAlpha: 0 }, { autoAlpha: 1, duration: 3.4, ease: 'power2.out' }, time)
    time += 2.9
  })
  hold(night, sold, WORD_FROM, { ...WORD_TO, duration: 7, stagger: 2, ease: 'sine.out' }, 88)

  const tide = one(section, '[data-tide]')
  const card = one(footer, '[data-footer-card]')
  const START_SCALE = 0.86
  // The card scales from its centre, so its top edge shows this much later than the footer's own.
  const late = () => {
    const drop = (card.offsetHeight * (1 - START_SCALE)) / 2
    return drop / (1 + drop / footer.offsetHeight)
  }
  // The circle's top edge and the card's top edge come over the bottom of the window together.
  const rise = {
    trigger: footer,
    start: () => `top+=${late()} bottom`,
    end: 'bottom bottom',
    scrub: true,
    invalidateOnRefresh: true
  }
  // The circle scrolls with the page while its radius grows by 2.15 px for each px scrolled.
  const travel = () => footer.offsetHeight - late()
  const radius = () => 502 * (window.innerWidth / 1440)
  const circle = (scrolled: number) =>
    `circle(${radius() + 2.15 * scrolled}px at 50% ${window.innerHeight + radius() - scrolled}px)`
  const flood = gsap.fromTo(
    tide,
    { clipPath: () => circle(0) },
    { clipPath: () => circle(travel()), ease: 'none', scrollTrigger: rise }
  )
  // The building falls back while the circle covers it.
  gsap.fromTo(
    '[data-closing-frame]',
    { scale: 1, yPercent: 0 },
    {
      scale: 0.82,
      yPercent: 6,
      ease: 'none',
      scrollTrigger: {
        ...rise,
        end: () => `top+=${footer.offsetHeight * 0.55} bottom`
      }
    }
  )

  const arrive = {
    trigger: footer,
    end: 'bottom bottom',
    scrub: true,
    invalidateOnRefresh: true
  }
  gsap.fromTo(
    card,
    { scale: START_SCALE },
    {
      scale: 1,
      ease: 'none',
      scrollTrigger: { ...arrive, start: 'top bottom' }
    }
  )
  hold(
    gsap.timeline({
      scrollTrigger: {
        ...arrive,
        start: () => `top+=${footer.offsetHeight * 0.31} bottom`
      }
    }),
    all(card, '[data-letter]'),
    { yPercent: 104 },
    { yPercent: 0, stagger: 0.12, ease: 'power2.out' },
    0
  )

  // Only this scene shows the building at night, so its photos stay out of the opening's way. The first scroll asks for
  // them, or a pause without one.
  const loadNight = gsap.delayedCall(4, () => {
    section.dataset.night = ''
    one<HTMLImageElement>(section, '[data-dark]').loading = 'eager'
  })
  ScrollTrigger.create({ start: 1, once: true, onEnter: () => loadNight.progress(1) })

  // Shift+Tab out of the footer reaches the closing Sign In under the circle. The browser counts it as in view, so the
  // page has to go back to where it shows.
  const signIn = one(section, '[data-close-sign-in]')
  const uncover = () => {
    const covered = flood.scrollTrigger!.start
    if (signIn.matches(':focus-visible') && window.scrollY > covered)
      window.scrollTo({ top: covered, behavior: 'instant' })
  }
  signIn.addEventListener('focus', uncover)
  return () => signIn.removeEventListener('focus', uncover)
}
