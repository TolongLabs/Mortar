import type { ComponentProps } from 'react'
import { PHOTOS, photoSrc, type PhotoName } from './landingImages'

type PhotoProps = Omit<ComponentProps<'img'>, 'src' | 'srcSet' | 'alt'> & {
  name: PhotoName
  /** The photo phones show instead. */
  phone?: PhotoName
}

/** A decorative landing photo as AVIF with a WebP fallback. It loads lazily unless it asks for high priority. */
export function Photo({ name, phone, sizes, ...img }: PhotoProps) {
  const photo = PHOTOS[name]
  const width = photo.widths[0]
  return (
    <picture>
      {phone &&
        (['avif', 'webp'] as const).map((ext) => (
          <source
            key={ext}
            media="(max-width: 899px)"
            type={`image/${ext}`}
            srcSet={photoSrc(PHOTOS[phone], ext)}
            sizes={PHOTOS[phone].sizes}
          />
        ))}
      <source type="image/avif" srcSet={photoSrc(photo, 'avif')} sizes={sizes ?? photo.sizes} />
      <img
        src={`/landing/v3/${photo.base}-${width}.webp`}
        srcSet={photoSrc(photo, 'webp')}
        sizes={sizes ?? photo.sizes}
        width={width}
        height={Math.round(width * photo.height)}
        alt=""
        draggable={false}
        decoding="async"
        loading={img.fetchPriority === 'high' ? 'eager' : 'lazy'}
        {...img}
      />
    </picture>
  )
}
