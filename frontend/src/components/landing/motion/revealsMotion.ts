import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { blurIn, type SplitCollector } from './splits'

function rollProofFigure(element: HTMLElement) {
  const value = element.dataset.proofFigure ?? element.textContent ?? ''
  const digits = value.split('')
  element.textContent = ''
  const inners = digits.map((digit) => {
    const outer = document.createElement('span')
    outer.className = 'inline-block overflow-clip align-baseline'
    const inner = document.createElement('span')
    inner.className = 'inline-block'
    inner.textContent = digit
    outer.append(inner)
    element.append(outer)
    return inner
  })
  inners.forEach((inner, place) => {
    const target = Number(digits[place])
    const proxy = { current: 0 }
    gsap.to(proxy, {
      current: target,
      duration: 0.9,
      delay: place * 0.08,
      ease: 'expo.out',
      onUpdate: () => {
        inner.textContent = String(Math.round(proxy.current))
      },
      onComplete: () => {
        inner.textContent = digits[place]
      }
    })
  })
  return () => {
    element.textContent = value
  }
}

export function buildReveals(root: HTMLElement, splits: SplitCollector) {
  const cleanups: (() => void)[] = []

  root.querySelectorAll('[data-split="lines"]').forEach((element) => {
    if (element.hasAttribute('data-hero-lead')) return
    gsap.from(splits.lines(element), {
      ...blurIn,
      duration: 0.7,
      ease: 'back.out(1.3)',
      scrollTrigger: { trigger: element, start: 'top 85%', once: true }
    })
  })

  const photos = root.querySelectorAll('[data-act-photo]')
  ScrollTrigger.batch(photos, {
    start: 'top 85%',
    once: true,
    onEnter: (batch) =>
      gsap.fromTo(
        batch,
        { clipPath: 'inset(0% 100% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.9, ease: 'expo.out', clearProps: 'clipPath' }
      )
  })

  const desks = root.querySelectorAll('[data-desk]')
  gsap.set(desks, { opacity: 0, y: 16, scale: 0.9 })
  ScrollTrigger.batch(desks, {
    start: 'top 85%',
    once: true,
    onEnter: (batch) =>
      gsap.to(batch, {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.7,
        stagger: 0.1,
        ease: 'back.out(1.3)',
        clearProps: 'scale,transform'
      })
  })
  desks.forEach((desk) => {
    const avatar = desk.querySelector('img')
    if (avatar)
      gsap.fromTo(
        avatar,
        { yPercent: -8 },
        {
          yPercent: 8,
          ease: 'none',
          scrollTrigger: { trigger: desk, start: 'top bottom', end: 'bottom top', scrub: 0.4 }
        }
      )
  })

  const proof = root.querySelector('[data-proof]')
  if (proof) {
    const figures = Array.from(proof.querySelectorAll<HTMLElement>('[data-proof-figure]'))
    ScrollTrigger.create({
      trigger: proof,
      start: 'top 60%',
      once: true,
      onEnter: () => figures.forEach((figure) => cleanups.push(rollProofFigure(figure)))
    })
  }

  const close = root.querySelector('[data-close]')
  const closeHeading = close?.querySelector('[data-split="words"]')
  if (close && closeHeading) {
    const words = splits.words(closeHeading)
    const timeline = gsap.timeline({
      scrollTrigger: { trigger: close, start: 'top 70%', once: true }
    })
    timeline.fromTo(
      '[data-close-media]',
      { clipPath: 'inset(30% 35% 30% 35% round 40px)' },
      { clipPath: 'inset(0% 0% 0% 0% round 28px)', duration: 1.2, ease: 'expo.inOut', clearProps: 'clipPath' },
      0
    )
    timeline.from(words, { ...blurIn, duration: 0.7, stagger: 0.04, ease: 'back.out(1.3)' }, 0.4)
    timeline.from('[data-close-action]', { opacity: 0, y: 8, duration: 0.6, ease: 'back.out(1.3)' }, 0.8)
  }

  const poster = root.ownerDocument.querySelector('[data-poster-word]')
  if (poster)
    gsap.from(poster, {
      yPercent: 40,
      opacity: 0,
      scale: 0.94,
      duration: 0.9,
      ease: 'expo.out',
      clearProps: 'transform,opacity',
      // The wordmark ends the page, so trigger as soon as its top enters: a later start is never reached.
      scrollTrigger: { trigger: poster, start: 'top bottom', once: true }
    })

  return () => cleanups.forEach((cleanup) => cleanup())
}
