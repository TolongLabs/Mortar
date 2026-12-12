import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

export function Closing() {
  return (
    <section
      data-close
      className="m-4 flex min-h-[70vh] flex-col items-start justify-center gap-8 rounded-v2-xl bg-v2-card-ink p-6 text-v2-card-paper dark:text-v2-text md:p-16"
    >
      <h2 className="text-[clamp(2rem,1rem+4vw,4rem)] leading-tight tracking-[-0.05em]">
        Booked Is Not Sold.
        <br />
        <span data-close-sweep>Signed Is.</span>
      </h2>
      <Button variant="accent" size="lg" asChild>
        <Link to="/sign-in">Open Mortar</Link>
      </Button>
    </section>
  )
}
