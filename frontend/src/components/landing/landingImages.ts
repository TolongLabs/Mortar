type Photo = { base: string; widths: number[]; height: number; sizes: string }

// The facade is drawn wider than its frame (see --l-plate in landing.css, which this follows).
const FACADE = 'max(98vw, 203vh, min(128vw, 229vh))'
const facade = (name: string): Photo => ({ base: name, widths: [1774, 2560], height: 0.5, sizes: FACADE })
const square = (name: string): Photo => ({ base: name, widths: [1200], height: 1, sizes: '50vw' })

export const PHOTOS = {
  dusk: facade('dusk'),
  night: facade('night'),
  /** The night photo with its windows off, for the closing scene. */
  unlit: facade('unlit'),
  /** The dusk photo, already blurred and darkened, so the page never runs a live blur over the whole window. */
  duskBlur: { base: 'dusk-blur', widths: [640], height: 0.5, sizes: '640px' },
  /** The same with the phone frame's lighter blur. */
  duskSoft: { base: 'dusk-soft', widths: [800], height: 0.5, sizes: '800px' },
  /** The empty flat behind the hero's booking card. */
  unit: { base: 'unit', widths: [320, 640], height: 1.25, sizes: '(min-width: 900px) 200px, 120px' },
  papers: square('papers'),
  bank: square('bank'),
  approval: square('approval'),
  signing: square('signing'),
  forecast: square('forecast')
} satisfies Record<string, Photo>

export type PhotoName = keyof typeof PHOTOS

export const photoSrc = (photo: Photo, ext: 'avif' | 'webp') =>
  photo.widths.map((width) => `/landing/v3/${photo.base}-${width}.${ext} ${width}w`).join(', ')
