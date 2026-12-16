import { Link } from 'react-router-dom'

/** The quiet line under a step What Works kept, linking to how Mortar learned it. */
export function LearnedByMortar() {
  return (
    <Link
      to="/what-works"
      className="inline-block self-start rounded-v2-xs text-[12px] font-normal leading-4 text-v2-text-secondary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-v2-focus"
    >
      Learned By Mortar
    </Link>
  )
}
