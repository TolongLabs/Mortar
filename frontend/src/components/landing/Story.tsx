import { Tower } from './tower/Tower'
import { StoryCaseCard } from './StoryCaseCard'
import { StageTrack } from './StageTrack'

const acts = [
  ['See Every Unit', 'Every booking in the tower, signed or still waiting.'],
  ['Name The Blocker', 'Mortar AI says what is stuck and who moves next.'],
  ['Sign The SPA', 'A person confirms each step. Then the unit is sold.']
]
const legend = [
  ['SPA Signed', 'bg-v2-signed-bg'],
  ['With Bank', 'bg-v2-info-bg'],
  ['Watch', 'bg-v2-warning-bg'],
  ['At Risk', 'bg-v2-danger-bg'],
  ['Booked', 'border border-v2-strong bg-v2-surface']
]

function TowerFigure({ size }: { size: 'panel' | 'stage' }) {
  return (
    <figure className="grid justify-items-center gap-4">
      <Tower size={size} />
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

function Act({ index }: { index: number }) {
  const [title, line] = acts[index]
  return (
    <div className="max-w-sm space-y-2">
      <span className="text-[15px] leading-5 font-light">0{index + 1}</span>
      <h3 className="text-[17px] leading-6 font-medium">{title}</h3>
      <p className="v2-body text-v2-text-secondary">{line}</p>
    </div>
  )
}

export function Story() {
  const heading = <h2 className="text-[34px] leading-10 tracking-tight">From Booked To Signed</h2>
  return (
    <section id="story" data-story className="mx-4 scroll-mt-16">
      <div data-story-panels className="mx-auto max-w-3xl space-y-4 pt-16">
        {heading}
        {acts.map(([title], index) => (
          <article
            key={title}
            data-act={index + 1}
            className="grid justify-items-center gap-8 rounded-v2-xl bg-v2-shell px-4 py-10 shadow-v2-shell"
          >
            <Act index={index} />
            {
              [<TowerFigure key="tower" size="panel" />, <StoryCaseCard key="case" />, <StageTrack key="track" />][
                index
              ]
            }
          </article>
        ))}
      </div>
      <div
        data-story-stage
        className="sticky top-0 h-dvh grid-cols-[40%_60%] items-center rounded-v2-xl bg-v2-shell p-4 shadow-v2-shell"
      >
        <div className="space-y-8 px-6">
          {heading}
          <ol data-story-rail className="space-y-6">
            {acts.map(([title], index) => (
              <li key={title} data-step={index + 1}>
                <Act index={index} />
              </li>
            ))}
          </ol>
        </div>
        <div className="grid justify-items-center gap-4">
          <div className="relative flex w-full items-center justify-between gap-4">
            <div className="w-[42%] shrink-0 origin-left max-[1180px]:scale-75">
              <TowerFigure size="stage" />
            </div>
            <svg
              data-leader
              aria-hidden="true"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 size-full stroke-v2-text"
              fill="none"
            >
              <path pathLength="1" d="M20 18 H35 L46 32 H60" strokeWidth="0.25" />
            </svg>
            <StoryCaseCard />
          </div>
          <StageTrack />
        </div>
      </div>
    </section>
  )
}
