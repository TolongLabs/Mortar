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
    <div data-act-photo className="relative overflow-clip rounded-v2-lg min-[900px]:self-stretch">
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
          className="aspect-square w-full object-cover min-[900px]:absolute min-[900px]:inset-0 min-[900px]:size-full"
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
    <div className="w-full max-w-sm space-y-2">
      <div className="flex items-center gap-3">
        <h3 className="text-[17px] leading-6 font-medium tracking-[-0.01em]">{title}</h3>
        <span className="ml-auto flex items-center gap-1 text-xs tabular-nums" aria-hidden="true">
          0{index + 1}
          {acts.map(([step], position) => (
            <span key={step} className={`h-0.5 w-4 ${position === index ? 'bg-v2-primary' : 'bg-v2-strong'}`} />
          ))}
        </span>
      </div>
      <p className="v2-body text-v2-text-secondary">{line}</p>
    </div>
  )
}

function ActVisual({ index }: { index: number }) {
  if (index === 0) return <TowerFigure />
  if (index === 1) return <StoryCaseCard />
  return (
    <div className="grid justify-items-center gap-4">
      <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-medium">
        <span className="font-v2-mono text-[13px] leading-[18px]">A-12-03</span>
        <StatusPill tone="signed">SPA Signed</StatusPill>
      </div>
      <Tower size="panel" />
      <StageTrack />
    </div>
  )
}

export function Story() {
  return (
    <section id="story" data-story className="scroll-mt-20 py-16 lg:py-24">
      <div data-story-room className="mx-auto w-[min(100%_-_2*clamp(20px,4vw,48px),1240px)]">
        <div data-story-stage>
          <h2 className="mb-6">From Booked To Signed</h2>
          <div data-story-panels className="grid grid-cols-1 gap-4">
            {acts.map(([title], index) => (
              <article
                key={title}
                data-act={index + 1}
                data-story-panel
                className="grid grid-cols-1 items-center gap-6 rounded-v2-lg bg-v2-shell p-4 shadow-v2-card sm:p-6 min-[900px]:grid-cols-2"
              >
                <div className="grid grid-cols-1 justify-items-center gap-4">
                  <ActHeading index={index} />
                  <ActVisual index={index} />
                </div>
                <ActPhoto index={index} />
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
