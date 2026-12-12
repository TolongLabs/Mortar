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
  clearProps: 'filter,scale,transform'
}
