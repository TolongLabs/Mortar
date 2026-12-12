const landing = '/landing'

function sized(name: string, widths: number[], ext: 'avif' | 'webp') {
  return widths.map((width) => `${landing}/${name}-${width}.${ext} ${width}w`).join(', ')
}

export const heroImages = (theme: 'light' | 'dark') => ({
  wideAvif: sized(`hero-${theme}`, [1280, 1920, 2560], 'avif'),
  wideWebp: sized(`hero-${theme}`, [1280, 1920, 2560], 'webp'),
  tallAvif: sized(`hero-tall-${theme}`, [828, 1080], 'avif'),
  tallWebp: sized(`hero-tall-${theme}`, [828, 1080], 'webp'),
  fallback: `${landing}/hero-tall-${theme}-828.webp`
})

export const actImages = [1, 2, 3].map((act) => ({
  avif: sized(`act-${act}`, [800, 1200], 'avif'),
  webp: sized(`act-${act}`, [800, 1200], 'webp'),
  src: `${landing}/act-${act}-800.webp`
}))

export const closeImages = {
  avif: sized('close', [1600, 2560], 'avif'),
  webp: sized('close', [1600, 2560], 'webp'),
  src: `${landing}/close-1600.webp`
}
