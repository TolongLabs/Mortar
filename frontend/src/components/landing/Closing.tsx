import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { closeImages } from './landingImages'

export function Closing() {
  return (
    <section
      data-close
      className="relative mx-auto w-[min(100%_-_2*clamp(20px,4vw,48px),1240px)] mt-6 mb-6 flex min-h-[70vh] items-center overflow-clip rounded-v2-xl bg-v2-card-ink px-6 py-16 text-v2-on-image md:px-16 lg:py-24"
    >
      <div data-close-media className="pointer-events-none absolute inset-0 overflow-clip">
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
      <div className="pointer-events-none absolute inset-0 bg-linear-to-r from-v2-card-ink via-v2-card-ink/60 to-transparent" />
      <div data-reveal className="relative mx-auto w-full max-w-6xl space-y-6">
        <h2>
          Booked Is Not Sold.
          <br />
          Signed Is.
        </h2>
        <Button
          variant="secondary"
          size="lg"
          asChild
          className="focus-visible:outline-v2-on-image dark:bg-v2-primary dark:text-v2-on-primary dark:hover:bg-v2-primary-hover"
        >
          <Link to="/sign-in">Open Mortar</Link>
        </Button>
      </div>
    </section>
  )
}
