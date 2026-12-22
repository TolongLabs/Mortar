import { useEffect, useRef, useState } from 'react'
import { STEP_EVENT } from './landingEvents'

const STEPS = [
  {
    name: 'It Reads',
    body: 'A paper, a message or a quiet booking comes in. Mortar AI works out what it means for this case.'
  },
  {
    name: 'It Suggests',
    body: 'It names the next step and who should take it. A suggestion changes nothing by itself.'
  },
  {
    name: 'You Approve',
    body: 'A person approves the suggestion or dismisses it. No suggestion is recorded until then.'
  },
  {
    name: 'It Records',
    body: 'The approved step goes on the booking, so every desk on the case works from the same record.'
  }
]

/** Four steps where one is open and wide. A click, a moving pointer or the scroll opens the next. */
export function AiSteps() {
  const [open, setOpen] = useState(0)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = panel.current
    const follow = (event: Event) => setOpen((event as CustomEvent<number>).detail)
    node?.addEventListener(STEP_EVENT, follow)
    return () => node?.removeEventListener(STEP_EVENT, follow)
  }, [])

  return (
    <section id="mortar-ai" className="l-ai" aria-labelledby="landing-ai" data-ai>
      <div className="l-ai-stage">
        <div className="l-wrap">
          <h2 id="landing-ai" className="l-display" data-words>
            Mortar AI does the reading.{' '}
            <span className="l-faint">
              <br />
              People make the decisions.
            </span>
          </h2>
          <div ref={panel} className="l-steps" data-steps data-rise>
            {STEPS.map(({ name, body }, index) => {
              const place = { '--at': index, '--pushed': index > open ? 1 : 0 } as React.CSSProperties
              return (
                <button
                  key={name}
                  type="button"
                  className="l-step"
                  style={place}
                  aria-expanded={index === open}
                  data-ground={index === open ? 'dark' : 'light'}
                  onClick={() => setOpen(index)}
                  // Only a pointer that moves counts: the page scrolling under a still one must not open a step.
                  onPointerMove={(event) => {
                    if (event.pointerType === 'mouse' && (event.movementX || event.movementY)) setOpen(index)
                  }}
                >
                  <span className="l-step-fill" />
                  <span className="l-step-wide">
                    <span className="l-step-in">
                      <span className="l-step-no">Step {index + 1}</span>
                      <span className="l-step-name">{name}</span>
                      <span className="l-step-body">{body}</span>
                    </span>
                  </span>
                  <span className="l-step-slim" aria-hidden={index === open}>
                    <span className="l-step-in">
                      <span className="l-step-no">Step {index + 1}</span>
                      <span className="l-step-name">{name}</span>
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
