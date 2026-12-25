import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

/** The quiet line under a step What Works kept, linking to how Mortar learned it. */
export function LearnedByMortar() {
  return (
    <Button asChild variant="ghost" size="sm" className="self-start">
      <Link to="/what-works">Learned By Mortar</Link>
    </Button>
  )
}
