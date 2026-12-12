import { gsap } from 'gsap'
import { blurIn, itemIn, openMask } from './splits'

function actTimeline(panel: Element, stacked: boolean, start: string, end: string) {
  return gsap.timeline({
    defaults: { ease: stacked ? 'none' : 'expo.out' },
    scrollTrigger: stacked
      ? { trigger: panel, start, end, scrub: 0.4 }
      : { trigger: panel, start: 'top 75%', once: true }
  })
}

function lightTower(panel: Element, stacked: boolean) {
  const select = gsap.utils.selector(panel)
  const floors = {
    duration: 0.12,
    stagger: (_index: number, cell: HTMLElement) => (Number(cell.dataset.floor) - 1) * 0.06
  }
  actTimeline(panel, stacked, 'top 55%', 'top 10%')
    .from(select('[data-state="signed"]'), { '--signed': 0, ...floors }, 0)
    .from(select('[data-state="watch"], [data-state="risk"], [data-state="bank"]'), { opacity: 0, ...floors }, 0)
}

function revealCase(panel: Element, stacked: boolean) {
  const select = gsap.utils.selector(panel)
  const ease = stacked ? 'none' : 'back.out(1.3)'
  actTimeline(panel, stacked, 'top 65%', 'top 6%')
    .fromTo(
      select('[data-leader] path'),
      { strokeDasharray: 1, strokeDashoffset: 1 },
      { strokeDashoffset: 0, duration: 0.9 },
      0
    )
    .from(select('[data-case-card]'), { ...itemIn, ease }, 0)
    .from(select('[data-word]'), { ...blurIn, ease, stagger: 0.025, duration: 0.7 }, 0.3)
    .from(select('[data-case-confirm]'), { ...itemIn, ease }, 0.65)
}

function signUnit(panel: Element, stacked: boolean) {
  const select = gsap.utils.selector(panel)
  const focus = select('[data-cell-focus]')
  actTimeline(panel, stacked, 'top 28%', 'top -12%')
    .set(focus, { '--signed': 0 }, 0)
    .fromTo(focus, { '--ring': 0 }, { '--ring': 1, duration: 0.9 }, 0)
    .from(select('[data-track-fill]'), { scaleX: 0, duration: 0.9, ease: 'none' }, 0)
    .from(select('[data-stop] span'), { opacity: 0.2, duration: 0.12, stagger: 0.3 }, 0)
    .to(focus, { '--signed': 1, '--pass': 1, duration: 0.4 }, 0.9)
    .to(focus, { '--flash': 1, duration: 0.2, repeat: 1, yoyo: true }, 0.9)
    .to(select('[data-case-status-from]'), { opacity: 0, duration: 0.4 }, 0.9)
    .to(select('[data-case-status-to]'), { opacity: 1, duration: 0.4 }, 0.9)
}

export function buildStory(root: HTMLElement, stacked: boolean) {
  const panels = root.querySelectorAll('[data-story-panel]')
  if (panels.length < 3) return
  panels.forEach((panel, index) => {
    if (stacked && index > 0) {
      gsap.to(panels[index - 1], {
        scale: 0.86,
        '--dim': 0.3,
        ease: 'none',
        scrollTrigger: { trigger: panel, start: 'top bottom', end: 'top 16px', scrub: 0.4 }
      })
    }
    const photo = panel.querySelector('[data-act-photo]')
    if (photo) {
      gsap.fromTo(
        photo,
        { clipPath: 'inset(22% 28% 22% 28% round 40px)' },
        {
          ...openMask(20),
          duration: 1.1,
          ease: 'expo.out',
          scrollTrigger: { trigger: photo, start: 'top 85%', end: 'bottom 65%', fastScrollEnd: true, once: true }
        }
      )
    }
  })
  lightTower(panels[0], stacked)
  revealCase(panels[1], stacked)
  signUnit(panels[2], stacked)
}
