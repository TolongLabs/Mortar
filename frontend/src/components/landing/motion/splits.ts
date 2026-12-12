import { SplitText } from 'gsap/SplitText'

export type SplitCollector = {
  words: (element: Element) => HTMLElement[]
  lines: (element: Element) => HTMLElement[]
  revert: () => void
}

export function createSplits(): SplitCollector {
  const instances: SplitText[] = []
  function split(element: Element, type: 'words' | 'lines') {
    const instance = new SplitText(element as HTMLElement, { type, aria: 'none' })
    instances.push(instance)
    return (type === 'words' ? instance.words : instance.lines) as HTMLElement[]
  }
  return {
    words: (element) => split(element, 'words'),
    lines: (element) => split(element, 'lines'),
    revert: () => instances.forEach((instance) => instance.revert())
  }
}

export const blurIn = {
  opacity: 0,
  filter: 'blur(5px)',
  scale: 0.92,
  y: 8,
  clearProps: 'filter,transform,opacity'
}

export const itemIn = {
  opacity: 0,
  scale: 0.9,
  y: 16,
  duration: 0.6,
  ease: 'back.out(1.3)',
  clearProps: 'transform,opacity'
}

export const towerCard = 'inset(16% 8% 16% 60% round 40px)'

export function openMask(radius: number) {
  return {
    clipPath: `inset(0% 0% 0% 0% round ${radius}px)`,
    duration: 1.2,
    ease: 'expo.inOut',
    clearProps: 'clipPath'
  }
}
