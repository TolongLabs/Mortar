import { gsap } from 'gsap'

export function buildStory(root: HTMLElement) {
  const room = root.querySelector<HTMLElement>('[data-story-room]')
  const stage = root.querySelector<HTMLElement>('[data-story-stage]')
  const panels = Array.from(root.querySelectorAll('[data-story-panel]'))
  if (!room || !stage || !panels.length) return

  const timeline = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: room,
      start: 'top 80px',
      end: () => `+=${room.offsetHeight - stage.offsetHeight}`,
      scrub: 0.4
    }
  })
  panels.forEach((panel, index) => {
    if (index > 0) timeline.from(panel, { autoAlpha: 0, y: 24, duration: 0.35 })
    timeline.to({}, { duration: 0.4 })
    if (index < panels.length - 1) timeline.to(panel, { autoAlpha: 0, scale: 0.94, duration: 0.25 })
  })
}
