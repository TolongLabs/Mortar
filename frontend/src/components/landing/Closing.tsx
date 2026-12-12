import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { closeImages } from './landingImages'

export function Closing() {
  return (
    <section
      data-close
      className="relative m-4 flex min-h-[70vh] flex-col items-start justify-center gap-8 overflow-clip rounded-v2-xl bg-v2-card-ink p-6 text-v2-card-paper md:p-16"
    >
      <div data-close-media className="absolute inset-0 overflow-clip">
        <picture>
          <source type="image/avif" width={2560} height={1280} sizes="100vw" srcSet={closeImages.avif} />
          <source type="image/webp" width={2560} height={1280} sizes="100vw" srcSet={closeImages.webp} />
          <img
            src={closeImages.src}
            alt=""
            loading="lazy"
            decoding="async"
            width={2560}
            height={1280}
            className="size-full object-cover"
          />
        </picture>
      </div>
      <h2 data-split="words" className="relative text-[clamp(2rem,1rem+4vw,4rem)] leading-tight tracking-[-0.05em]">
        Booked Is Not Sold.
        <br />
        Signed Is.
      </h2>
      <span data-close-action className="relative">
        <Button variant="secondary" size="lg" asChild>
          <Link to="/sign-in">Open Mortar</Link>
        </Button>
      </span>
    </section>
  )
}
