import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { STEP_EVENT } from '../landingEvents'
import { all, hold, one, SETTLE, WORD_FROM, WORD_TO, type Splits } from './feel'

/** Headings settle in word by word, once. */
export function buildReveals(root: HTMLElement, splits: Splits) {
  all(root, '[data-words]').forEach((heading) => {
    const words = splits.words(heading)
    const settle = gsap.timeline({ scrollTrigger: { trigger: heading, start: 'top 80%', once: true } })
    hold(settle, words, WORD_FROM, { ...WORD_TO, ...SETTLE, stagger: 0.055 }, 0)
  })

  all(root, '[data-rise]').forEach((block) => {
    gsap.from(block, {
      autoAlpha: 0,
      scale: 0.94,
      y: 40,
      ...SETTLE,
      clearProps: 'all',
      scrollTrigger: { trigger: block, start: 'top 88%', once: true }
    })
  })

  // The unit number arrives as the hero's chip, then the chip dissolves and leaves its colour behind.
  const lead = one(root, '[data-journey-lead]')
  const thread = gsap.timeline({ scrollTrigger: { trigger: lead, start: 'top 86%', once: true } })
  hold(thread, lead, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, ...SETTLE }, 0)
  hold(thread, '[data-thread-chip]', { opacity: 1, scale: 0.8 }, { scale: 1, ...SETTLE }, 0.1)
  thread.to(
    '[data-thread-chip]',
    { opacity: 0, scale: 1.12, filter: 'blur(4px)', duration: 0.6, ease: 'power2.inOut' },
    1.15
  )

  gsap.from('[data-desk]', {
    autoAlpha: 0,
    scale: 0.9,
    y: 60,
    ...SETTLE,
    duration: 0.95,
    stagger: 0.09,
    clearProps: 'all',
    scrollTrigger: { trigger: '[data-desk]', start: 'top 86%', once: true }
  })
}

/** Desktop only: the coral block arrives full width, and the four steps open with the scroll. */
export function buildPanels(root: HTMLElement) {
  const block = one(root, '[data-team]')
  gsap.fromTo(
    block,
    { scale: 0.88 },
    {
      scale: 1,
      transformOrigin: '50% 0%',
      ease: 'none',
      scrollTrigger: { trigger: block, start: 'top bottom', end: 'top 25%', scrub: true }
    }
  )

  const steps = one(root, '[data-steps]')
  let last = 0
  ScrollTrigger.create({
    trigger: one(root, '[data-ai]'),
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: ({ progress }) => {
      const step = Math.min(3, Math.floor(progress * 4))
      if (step === last) return
      last = step
      steps.dispatchEvent(new CustomEvent(STEP_EVENT, { detail: step }))
    }
  })
}
