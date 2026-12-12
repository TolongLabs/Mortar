import { StatusPill } from '@/components/v2/Card'
import { actImages } from './landingImages'
import { StageTrack } from './StageTrack'
import { StoryCaseCard } from './StoryCaseCard'
import { Tower } from './tower/Tower'

const acts = [
  ['See Every Unit', 'Every booking in the tower, signed or still waiting.'],
  ['Name The Blocker', 'Mortar AI says what is stuck and who moves next.'],
  ['Sign The SPA', 'A person confirms each step. Then the unit is sold.']
] as const

const legend = [
  ['SPA Signed', 'bg-v2-signed-bg'],
  ['With Bank', 'bg-v2-info-bg'],
  ['Watch', 'bg-v2-warning-bg'],
  ['At Risk', 'bg-v2-danger-bg'],
  ['Booked', 'border border-v2-strong bg-v2-surface']
] as const

function ActPhoto({ index }: { index: number }) {
  const image = actImages[index]
  return (
    <div data-act-photo className="overflow-clip rounded-v2-lg">
      <picture>
        <source
          type="image/avif"
          width={1200}
          height={1200}
          sizes="(min-width: 900px) 40vw, 100vw"
          srcSet={image.avif}
        />
        <source
          type="image/webp"
          width={1200}
          height={1200}
          sizes="(min-width: 900px) 40vw, 100vw"
          srcSet={image.webp}
        />
        <img
          src={image.src}
          width={1200}
          height={1200}
          loading="lazy"
          decoding="async"
          alt=""
          className="aspect-square w-full object-cover"
        />
      </picture>
    </div>
  )
}

function TowerFigure() {
  return (
    <figure className="grid justify-items-center gap-4">
      <Tower size="stage" />
      <ul className="flex flex-wrap justify-center gap-2 text-xs font-medium">
        {legend.map(([label, tone]) => (
          <li key={label} className="flex items-center gap-1">
            <span className={`size-3 rounded-v2-sm ${tone}`} />
            {label}
          </li>
        ))}
      </ul>
      <figcaption className="sr-only">
        An example tower of 84 units, each booked, waiting on the bank or signed. These figures are illustrative.
      </figcaption>
    </figure>
  )
}

function ActHeading({ index }: { index: number }) {
  const [title, line] = acts[index]
  return (
    <div className="max-w-sm space-y-2">
      <span className="text-[15px] leading-5 font-light">0{index + 1}</span>
      <h3 className="text-[17px] leading-6 font-medium">{title}</h3>
      <p className="v2-body text-v2-text-secondary">{line}</p>
    </div>
  )
}

function ActVisual({ index }: { index: number }) {
  if (index === 0) return <TowerFigure />
  if (index === 1)
    return (
      <div className="grid justify-items-center gap-4">
        <svg
          data-leader
          aria-hidden="true"
          viewBox="0 0 100 12"
          preserveAspectRatio="none"
          className="h-12 w-full max-w-sm stroke-v2-text"
          fill="none"
        >
          <path pathLength="1" d="M4 10 H50 V2 H96" strokeWidth="0.6" />
        </svg>
        <StoryCaseCard />
      </div>
    )
  return (
    <div className="grid justify-items-center gap-8">
      <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-medium">
        <span className="font-v2-mono text-[13px] leading-[18px]">A-12-03</span>
        <span className="relative">
          <span data-case-status-from>
            <StatusPill tone="info">With Bank</StatusPill>
          </span>
          <span data-case-status-to aria-hidden="true" className="absolute inset-0 opacity-0">
            <StatusPill tone="signed">SPA Signed</StatusPill>
          </span>
        </span>
      </div>
      <Tower size="panel" />
      <StageTrack />
    </div>
  )
}

export function Story() {
  return (
    <section id="story" data-story className="mx-4 scroll-mt-16 pt-16">
      <h2 data-split="lines" className="mx-auto mb-8 max-w-3xl text-[34px] leading-10 tracking-tight">
        From Booked To Signed
      </h2>
      <div data-story-panels className="mx-auto max-w-6xl space-y-4">
        {acts.map(([title], index) => (
          <article
            key={title}
            data-act={index + 1}
            data-story-panel
            className="grid min-h-[calc(100dvh-2rem)] grid-cols-1 items-center gap-8 rounded-v2-xl bg-v2-shell px-4 py-10 shadow-v2-shell lg:grid-cols-2 lg:px-10"
          >
            <div className="grid justify-items-center gap-8">
              <ActHeading index={index} />
              <ActVisual index={index} />
            </div>
            <ActPhoto index={index} />
          </article>
        ))}
      </div>
    </section>
  )
}
