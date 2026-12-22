import { Check, X } from 'lucide-react'

const PANES = [
  {
    side: 'before',
    tag: 'Before',
    title: ['Asking around', 'to find out', 'what is stuck.'],
    points: [
      'Papers scattered across chats.',
      'Nobody sure whose move it is.',
      'Quiet bookings found too late.',
      'Signings guessed, not counted.'
    ]
  },
  {
    side: 'after',
    tag: 'With Mortar',
    title: ['Knowing what', 'is stuck, and', 'who moves next.'],
    points: [
      'Every paper on the booking.',
      'One next step, one owner.',
      'Quiet bookings flagged early.',
      'Signings forecast from records.'
    ]
  }
] as const

/** Text set on fixed lines, with real spaces so it still reads as one sentence. */
export function Lines({ of }: { of: readonly string[] }) {
  return of.map((line, index) => (
    <span key={line}>
      {index > 0 && <br />}
      {line}{' '}
    </span>
  ))
}

/** A headline that splits, and the two ways of working behind it. */
export function Compare() {
  return (
    <section className="l-compare" aria-labelledby="landing-compare" data-ground="light" data-compare>
      <div className="l-compare-stage">
        <h2 id="landing-compare" className="l-split l-display" data-split>
          <span data-split-line>
            What changes <br className="min-[900px]:hidden" />
            <span className="l-faint">when</span>{' '}
          </span>
          <span data-split-line className="l-faint">
            Mortar holds the booking.
          </span>
        </h2>
        <div className="l-pair">
          {PANES.map(({ side, tag, title, points }) => {
            const Icon = side === 'before' ? X : Check
            return (
              <article
                key={side}
                className={`l-${side}`}
                data-pane={side}
                data-ground={side === 'after' ? 'coral' : 'light'}
              >
                <div className="l-pane" data-pane-face>
                  <div className="l-pane-in" data-pane-in>
                    <p className="l-pane-tag">{tag}</p>
                    <h3>
                      <Lines of={title} />
                    </h3>
                    <ul>
                      {points.map((point) => (
                        <li key={point}>
                          <span className="l-tick" data-tick>
                            <Icon aria-hidden="true" />
                          </span>
                          {point}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
