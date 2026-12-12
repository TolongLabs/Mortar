import { gsap } from 'gsap'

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

function signUnit(
  timeline: gsap.core.Timeline,
  panel: Element,
  ringAt: number,
  signAt: number,
  duration: number,
  fade: number
) {
  const select = gsap.utils.selector(panel)
  const focus = select('[data-cell-focus]')
  timeline
    .set(focus, { '--signed': 0 }, 0)
    .fromTo(focus, { '--ring': 0 }, { '--ring': 1, duration: Math.max(0.2, signAt - ringAt) }, ringAt)
    .to(focus, { '--signed': 1, '--pass': 1, duration }, signAt)
    .to(focus, { '--flash': 1, duration: 2, repeat: 1, yoyo: true }, signAt)
    .to(select('[data-case-status-from]'), { opacity: 0, duration: fade }, signAt)
    .to(select('[data-case-status-to]'), { opacity: 1, duration: fade }, signAt)
}

function desktopStory(panels: NodeListOf<Element>) {
  const select1 = gsap.utils.selector(panels[1])
  const select2 = gsap.utils.selector(panels[2])
  const timeline = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: '[data-story]', start: 'top top', end: 'bottom bottom', scrub: 0.4 }
  })
  lightTower(timeline, panels[0], 0, 30)
  timeline
    .to(panels[0], { scale: 0.86, filter: 'brightness(0.7)', duration: 10 }, 30)
    .fromTo(
      select1('[data-leader] path'),
      { strokeDasharray: 1, strokeDashoffset: 1 },
      { strokeDashoffset: 0, duration: 8 },
      38
    )
    .from(select1('[data-case-card]'), { y: 24, opacity: 0, duration: 10 }, 36)
    .fromTo(select1('[data-case-status-from]'), { opacity: 0 }, { opacity: 1, duration: 4 }, 44)
    .from(select1('[data-word]'), { opacity: 0, stagger: 1, duration: 3 }, 48)
    .from(select1('[data-case-confirm]'), { opacity: 0, y: 8, duration: 5 }, 56)
    .to(panels[1], { scale: 0.86, filter: 'brightness(0.7)', duration: 10 }, 62)
    .from(select2('[data-track]'), { opacity: 0, duration: 4 }, 66)
    .from(select2('[data-track-fill]'), { scaleX: 0, duration: 18 }, 70)
    .from(select2('[data-stop] span'), { opacity: 0.2, stagger: 6, duration: 1 }, 69)
  signUnit(timeline, panels[2], 74, 88, 4, 4)
  timeline.to({}, { duration: 8 }, 92)
}

function mobileStory(panels: NodeListOf<Element>) {
  panels.forEach((panel, index) => {
    const select = gsap.utils.selector(panel)
    const timeline = gsap.timeline({
      defaults: { ease: 'expo.out' },
      scrollTrigger: { trigger: panel, start: 'top 75%', once: true }
    })
    if (index === 0) lightTower(timeline, panel, 0, 0.9)
    if (index === 1)
      timeline
        .fromTo(
          select('[data-leader] path'),
          { strokeDasharray: 1, strokeDashoffset: 1 },
          { strokeDashoffset: 0, duration: 0.9 },
          0
        )
        .from(select('[data-case-card]'), { opacity: 0, y: 24, duration: 1.2 }, 0)
        .from(select('[data-word]'), { opacity: 0, stagger: 0.04, duration: 0.5 }, 0.4)
        .from(select('[data-case-confirm]'), { opacity: 0, y: 8, duration: 0.4 }, 0.8)
    if (index === 2) {
      timeline
        .from(select('[data-track-fill]'), { scaleX: 0, duration: 0.9 }, 0)
        .from(select('[data-stop] span'), { opacity: 0.2, duration: 0.15, stagger: 0.25 }, 0)
      signUnit(timeline, panel, 0, 0.4, 0.6, 0.4)
    }
  })
}

export function buildStory(root: HTMLElement, isDesktop: boolean) {
  const panels = root.querySelectorAll('[data-story-panel]')
  if (panels.length < 3) return
  if (isDesktop) desktopStory(panels)
  else mobileStory(panels)
}
