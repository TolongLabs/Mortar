import { gsap } from 'gsap'
import { all, one, SETTLE, WORD_FROM, WORD_TO, type Splits } from './feel'

/** Resolves when the photo and the font can paint, so the opening never grows an empty card. */
function ready(photo: HTMLImageElement) {
  const waits: Promise<unknown>[] = [document.fonts.load('400 80px "Manrope Variable"')]
  if (!photo.complete || !photo.naturalWidth) waits.push(photo.decode())
  return Promise.allSettled(waits)
}

/** The photo grows from a small centred card to the framed hero, then the text, the card and Sign In settle in. */
export function buildOpening(root: HTMLElement, splits: Splits) {
  if (!('opening' in root.dataset)) return
  // A page that already sits further down has nothing to open.
  if (window.scrollY > window.innerHeight * 0.25) {
    delete root.dataset.opening
    return
  }
  const frame = one(root, '[data-hero-frame]')
  const small = Number(getComputedStyle(root).getPropertyValue('--l-open'))
  const corner = parseFloat(getComputedStyle(frame).borderRadius)
  const photo = one<HTMLImageElement>(root, '[data-hero-photo]')
  const card = { scale: small, radius: 12 / small }
  const draw = () => {
    frame.style.transform = `scale(${card.scale})`
    frame.style.clipPath = `inset(0 round ${card.radius}px)`
  }

  const patience = Number(root.dataset.opening) - performance.now()
  const opening = gsap.timeline({ paused: true })
  const words = splits.words(one(root, '[data-open="claim"]'))
  gsap.set(words, WORD_FROM)
  gsap.set(all(root, '[data-open]:not([data-open="claim"])').concat(one(root, '.l-bar .l-action')), {
    opacity: 0,
    scale: 0.9,
    y: 10
  })
  gsap.set(photo, { scale: 1.45, transformOrigin: '60% 50%' })
  draw()
  delete root.dataset.opening

  const arrive = { opacity: 1, scale: 1, y: 0, clearProps: 'all', ...SETTLE }
  opening
    .to(card, { scale: 1, duration: 1.05, ease: 'expo.inOut', onUpdate: draw }, 0.35)
    // The visual radius runs from 12 to 40 px while the scale changes under it.
    .to(card, { radius: corner, duration: 0.95, ease: 'expo.inOut' }, 0.35)
    // The small card is cropped tight on the building, and the crop opens with the card.
    .to(photo, { scale: 1, duration: 1.05, ease: 'expo.inOut', clearProps: 'transform,transformOrigin' }, 0.35)
    .addLabel('grown')
    .set(frame, { clearProps: 'transform,clipPath' })
    .to(words, { ...WORD_TO, ...SETTLE, stagger: 0.045 }, 0.9)
    .to('[data-open="lead"]', arrive, 1.12)
    .to('[data-open="card"]', arrive, 1.2)
    .to('[data-open="sample"]', arrive, 1.32)
    .to('.l-bar .l-action', arrive, 1.5)
  let waiting = true
  const start = (from?: string) => {
    if (!waiting) return
    waiting = false
    window.clearTimeout(late)
    opening.play(from, false)
  }
  // A photo that keeps the page waiting loses its entrance: the text comes at once, and the photo fills in behind it.
  const late = window.setTimeout(start, patience, 'grown')
  void ready(photo).then(() => start())
  return () => {
    waiting = false
    window.clearTimeout(late)
    frame.style.removeProperty('transform')
    frame.style.removeProperty('clip-path')
  }
}
