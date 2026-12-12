import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

export function Closing() {
  return (
    <section
      data-close
      className="relative overflow-clip m-4 flex min-h-[70vh] flex-col items-start justify-center gap-8 rounded-v2-xl bg-v2-card-ink p-6 text-v2-card-paper dark:text-v2-text md:p-16"
    >
      <img
        src="/landing/hero-tall-dark-828.webp"
        alt=""
        loading="lazy"
        width={828}
        height={1240}
        className="mx-auto h-64 w-full object-cover object-bottom md:absolute md:inset-y-0 md:right-0 md:h-full md:w-1/2"
      />
      <h2 className="relative text-[clamp(2rem,1rem+4vw,4rem)] leading-tight tracking-[-0.05em]">
        Booked Is Not Sold.
        <br />
        <span className="relative inline-block whitespace-nowrap">
          <span className="block opacity-60">Signed Is.</span>
          <span data-close-sweep aria-hidden="true" className="absolute inset-0">
            Signed Is.
          </span>
        </span>
      </h2>
      <Button variant="secondary" size="lg" asChild>
        <Link to="/sign-in">Open Mortar</Link>
      </Button>
    </section>
  )
}
