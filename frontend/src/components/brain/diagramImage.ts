/**
 * A drawn diagram as a PNG, painted from the SVG on the page. Each colour and font is read from what the browser
 * worked out, so the picture matches the theme and uses the loaded font.
 */
const SCALE = 2
const PAD = 24

const painted = (value: string) => value && value !== 'none' && value !== 'transparent'

function paint(ctx: CanvasRenderingContext2D, element: Element) {
  const style = getComputedStyle(element)
  if (style.display === 'none') return
  const n = (name: string) => Number(element.getAttribute(name) ?? 0)
  ctx.save()
  ctx.fillStyle = style.fill
  ctx.strokeStyle = style.stroke
  ctx.lineWidth = parseFloat(style.strokeWidth) || 1
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // The dashes of the arriving animation are not part of the drawing, so only the written ones count.
  ctx.setLineDash(element.getAttribute('stroke-dasharray')?.split(' ').map(Number) ?? [])
  if (element.tagName === 'text') {
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const anchor = element.getAttribute('text-anchor')
    ctx.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left'
    const turned = element.hasAttribute('transform')
    ctx.translate(n('x'), n('y'))
    if (turned) ctx.rotate(-Math.PI / 2)
    ctx.fillText(element.textContent ?? '', 0, 0)
  } else {
    let path: Path2D
    if (element.tagName === 'path') path = new Path2D(element.getAttribute('d')!)
    else {
      path = new Path2D()
      if (element.tagName === 'circle') path.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2)
      else path.roundRect(n('x'), n('y'), n('width'), n('height'), n('rx'))
    }
    // The state signs are drawn at their own origin and moved into place.
    const at = /translate\(([\d.-]+) ([\d.-]+)\)/.exec(element.parentElement?.getAttribute('transform') ?? '')
    if (at) ctx.translate(Number(at[1]), Number(at[2]))
    if (painted(style.fill)) ctx.fill(path)
    if (painted(style.stroke)) ctx.stroke(path)
  }
  ctx.restore()
}

export async function diagramPng(svg: SVGSVGElement, card: Element, title: string, basis: string): Promise<Blob> {
  await document.fonts?.ready
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No canvas')
  const style = getComputedStyle(card)
  const family = style.fontFamily
  const drawing = { w: Number(svg.getAttribute('width')), h: Number(svg.getAttribute('height')) }
  const width = Math.max(drawing.w, 320) + PAD * 2

  const titleFont = `500 16px ${family}`
  ctx.font = titleFont
  const heading: string[] = []
  for (const word of title.split(' ')) {
    const joined = heading.length ? `${heading[heading.length - 1]} ${word}` : word
    if (heading.length && ctx.measureText(joined).width <= width - PAD * 2) heading[heading.length - 1] = joined
    else heading.push(word)
  }
  const top = PAD + heading.length * 22 + 14
  const height = top + drawing.h + 14 + 16 + PAD
  canvas.width = width * SCALE
  canvas.height = height * SCALE
  ctx.scale(SCALE, SCALE)

  ctx.fillStyle = style.backgroundColor
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = style.color
  ctx.font = titleFont
  heading.forEach((line, i) => ctx.fillText(line, PAD, PAD + 16 + i * 22))
  ctx.fillStyle = getComputedStyle(card.querySelector('[data-basis]')!).color
  ctx.font = `400 12px ${family}`
  ctx.fillText(basis, PAD, height - PAD)

  ctx.translate((width - drawing.w) / 2, top)
  for (const element of svg.querySelectorAll('rect, path, circle, text')) paint(ctx, element)

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No image'))), 'image/png')
  )
}
