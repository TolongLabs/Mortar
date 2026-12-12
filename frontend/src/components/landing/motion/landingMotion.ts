import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

function lightTower(timeline: gsap.core.Timeline, panel: Element, start: number, duration: number) {
  const select = gsap.utils.selector(panel)
  const stalled = select('[data-state="watch"], [data-state="risk"], [data-state="bank"]')
  const floors = {
    duration: duration / 8,
    stagger: (_index: number, cell: HTMLElement) => ((Number(cell.dataset.floor) - 1) * duration) / 16
  }
  timeline
    .from(select('[data-state="signed"]'), { '--signed': 0, ...floors }, start)
    .from(stalled, { opacity: 0, ...floors }, start)
    .to(stalled, { opacity: 0.6, duration: duration / 12, repeat: 1, yoyo: true }, start + duration * 0.83)
}

function desktopStory(root: HTMLElement) {
  const stage = root.querySelector('[data-story-stage]')!
  const select = gsap.utils.selector(stage)
  const steps = stage.querySelectorAll('[data-step]')
  let current = -1
  function activate(time: number) {
    const index = time >= 64 ? 2 : time >= 34 ? 1 : 0
    if (index === current) return
    steps[current]?.removeAttribute('data-active')
    steps[index].setAttribute('data-active', '')
    current = index
  }
  activate(0)
  const svg = stage.querySelector<SVGSVGElement>('[data-leader]')
  const leader = svg?.querySelector('path')
  const cell = stage.querySelector('[data-cell-focus]')
  const card = stage.querySelector('[data-case-card]')
  // Draws the leader from the focus cell to the case card where they sit now
  // (the tower moves and scales in act 2), in the SVG's 0 to 100 box.
  function placeLeader() {
    if (!svg || !leader || !cell || !card) return
    const box = svg.getBoundingClientRect()
    if (!box.width || !box.height) return
    const from = cell.getBoundingClientRect()
    const to = card.getBoundingClientRect()
    const x = (v: number) => (((v - box.left) / box.width) * 100).toFixed(2)
    const y = (v: number) => (((v - box.top) / box.height) * 100).toFixed(2)
    const x1 = from.right
    const x2 = to.left
    const mid = (x1 + x2) / 2
    const y1 = from.top + from.height / 2
    const y2 = to.top + Math.min(48, to.height / 2)
    leader.setAttribute('d', `M${x(x1)} ${y(y1)} H${x(mid)} V${y(y2)} H${x(x2)}`)
  }
  const story = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: root.querySelector('[data-story]'), start: 'top top', end: 'bottom bottom', scrub: 0.8 },
    onUpdate() {
      const time = this.time()
      activate(time)
      if (time >= 40) placeLeader()
    }
  })
  story.addLabel('act1', 8).addLabel('act2', 34).addLabel('act3', 64)
  lightTower(story, stage, 8, 26)
  const focus = select('[data-cell-focus]')
  story
    .set(focus, { '--signed': 0 }, 0)
    .to(select('[data-tower]'), { xPercent: -18, scale: 0.82, duration: 10 }, 'act2')
    .fromTo(focus, { '--ring': 0 }, { '--ring': 1, duration: 4 }, 40)
    .fromTo(
      select('[data-leader] path'),
      { strokeDasharray: 1, strokeDashoffset: 1 },
      { strokeDashoffset: 0, duration: 7 },
      43
    )
    .from(select('[data-case-card]'), { y: 24, opacity: 0, duration: 9 }, 46)
    .fromTo(select('[data-case-status-from]'), { opacity: 0 }, { opacity: 1, duration: 4 }, 51)
    .from(select('[data-word]'), { opacity: 0, stagger: 1, duration: 3 }, 55)
    .from(select('[data-case-confirm]'), { opacity: 0, y: 8, duration: 5 }, 'act3')
    .from(select('[data-track]'), { opacity: 0, duration: 4 }, 66)
    .from(select('[data-track-fill]'), { scaleX: 0, duration: 18 }, 70)
    .from(select('[data-stop] span'), { opacity: 0.2, stagger: 6, duration: 1 }, 69)
    .to(focus, { '--signed': 1, '--pass': 1, duration: 4 }, 88)
    .to(focus, { '--flash': 1, duration: 2, repeat: 1, yoyo: true }, 88)
    .to(select('[data-case-status-from]'), { opacity: 0, duration: 4 }, 88)
    .to(select('[data-case-status-to]'), { opacity: 1, duration: 4 }, 88)
    .to({}, { duration: 8 }, 92)
  return () => steps.forEach((step) => step.removeAttribute('data-active'))
}

function mobileStory(root: HTMLElement) {
  root.querySelectorAll('[data-act]').forEach((panel, index) => {
    const select = gsap.utils.selector(panel)
    const timeline = gsap.timeline({
      defaults: { ease: 'expo.out' },
      scrollTrigger: { trigger: panel, start: 'top 75%', once: true }
    })
    if (index === 0) lightTower(timeline, panel, 0, 0.9)
    if (index === 1)
      timeline
        .from(select('[data-case-card]'), { opacity: 0, y: 24, duration: 1.2 }, 0)
        .from(select('[data-word]'), { opacity: 0, stagger: 0.04, duration: 0.5 }, 0.4)
        .from(select('[data-case-confirm]'), { opacity: 0, y: 8, duration: 0.4 }, 0.8)
    if (index === 2)
      timeline
        .from(select('[data-track-fill]'), { scaleX: 0, duration: 0.9 }, 0)
        .from(select('[data-stop] span'), { opacity: 0.2, duration: 0.15, stagger: 0.25 }, 0)
  })
}

export function startLandingMotion(root: HTMLElement) {
  gsap.registerPlugin(ScrollTrigger)
  const media = gsap.matchMedia(root)
  media.add(
    { isDesktop: '(min-width: 900px)', isMobile: '(max-width: 899px)', reduce: '(prefers-reduced-motion: reduce)' },
    (context) => {
      if (context.conditions?.reduce) return
      gsap
        .timeline({
          defaults: { ease: 'none' },
          scrollTrigger: { trigger: '[data-hero]', start: 'top top', end: 'bottom top', scrub: 0.8 }
        })
        .to('[data-hero-media]', { scale: 1.04, yPercent: 8, duration: 1 }, 0)
        .to('[data-hero-claim]', { opacity: 0, duration: 0.6 }, 0)
      const reset = context.conditions?.isDesktop ? desktopStory(root) : mobileStory(root)
      const sweep = root.querySelector('[data-close-sweep]')!
      gsap.from('[data-close] img', {
        scale: 1.04,
        duration: 1.2,
        ease: 'expo.out',
        scrollTrigger: {
          trigger: '[data-close]',
          start: 'top 70%',
          once: true,
          onEnter: () => sweep.setAttribute('data-play', '')
        }
      })
      const desks = root.querySelectorAll('[data-desk]')
      gsap.set(desks, { opacity: 0, y: 8 })
      let active = true
      ScrollTrigger.batch(desks, {
        start: 'top 85%',
        once: true,
        onEnter: (batch) => {
          if (active)
            context.add(() => {
              gsap.to(batch, { opacity: 1, y: 0, duration: 0.5, stagger: 0.04, ease: 'expo.out' })
            })
        }
      })
      root.dataset.motion = 'on'
      const refresh = () => {
        if (active) ScrollTrigger.refresh()
      }
      const image = root.querySelector('[data-hero] img')
      image?.addEventListener('load', refresh)
      void document.fonts.ready.then(refresh)
      refresh()
      return () => {
        active = false
        image?.removeEventListener('load', refresh)
        sweep.removeAttribute('data-play')
        reset?.()
        delete root.dataset.motion
      }
    }
  )
  return () => {
    media.revert()
    delete root.dataset.motion
  }
}
