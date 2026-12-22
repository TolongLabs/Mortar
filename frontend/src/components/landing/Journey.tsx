import { Lines } from './Compare'
import { FOCUS_UNIT } from './Hero'
import type { PhotoName } from './landingImages'
import { Photo } from './Photo'
import { ApprovalView, BankView, ForecastView, PapersView, SigningView } from './ProductViews'

type Step = {
  label: string
  photo: PhotoName
  title: string[]
  body: string
  covers: string[]
  View: () => React.JSX.Element
}

const STEPS: Step[] = [
  {
    label: 'Papers',
    photo: 'papers',
    title: ['Every paper,', 'in one place.'],
    body: 'Gin sends a payslip. Mortar reads it, checks that it belongs to this booking, and files it.',
    covers: ['Read on arrival', 'Matched to the buyer', 'Filed on the booking'],
    View: PapersView
  },
  {
    label: 'Bank',
    photo: 'bank',
    title: ['No bank goes', 'quiet unnoticed.'],
    body: 'Mortar counts the working days, then says who to call and what to ask.',
    covers: ['Working days counted', 'Banker named', 'Message drafted'],
    View: BankView
  },
  {
    label: 'Approval',
    photo: 'approval',
    title: ['AI proposes.', 'You approve.'],
    body: 'Mortar AI suggests the next step. No AI suggestion is recorded until a person says yes.',
    covers: ['Every change named', 'One click to approve', 'You have the final say'],
    View: ApprovalView
  },
  {
    label: 'Signing',
    photo: 'signing',
    title: ['No approval', 'left waiting.'],
    body: 'An approved loan with no signing date is not a sale yet. Mortar lists them, longest wait first.',
    covers: ['Signing date', 'Solicitor', 'Missed signings flagged'],
    View: SigningView
  },
  {
    label: 'Forecast',
    photo: 'forecast',
    title: ['Know what will', 'sign, and when.'],
    body: 'A forecast built from confirmed records, with its own accuracy check beside it.',
    covers: ['Expected signings', 'Likely range', 'Past accuracy'],
    View: ForecastView
  }
]

/** One booking's five steps, as cards that stick and stack. */
export function Journey() {
  return (
    <section id="how-it-works" className="l-journey" aria-labelledby="landing-journey" data-journey>
      <div className="l-wrap l-journey-title" data-journey-title>
        <h2 id="landing-journey" className="l-title" data-words>
          <Lines of={['From Booked', 'To Signed.']} />
        </h2>
        <p className="l-journey-lead" data-journey-lead>
          It starts with one unit,{' '}
          <span className="l-thread" data-thread>
            {FOCUS_UNIT}
            <span aria-hidden="true" className="l-thread-chip" data-thread-chip>
              {FOCUS_UNIT}
            </span>
          </span>
          . These are the five steps where a booking usually stalls.
        </p>
      </div>
      {STEPS.map(({ label, photo, title, body, covers, View }, index) => (
        <div key={label} className="l-slot" data-slot>
          <article className="l-card" data-ground="light" data-card>
            <div className="l-card-text">
              <p className="l-card-head">
                <span>{label}</span>
                <span>
                  {index + 1} of {STEPS.length}
                </span>
              </p>
              <h3>
                <Lines of={title} />
              </h3>
              <p className="l-card-body">{body}</p>
              <ul className="l-covers">
                {covers.map((cover) => (
                  <li key={cover}>{cover}</li>
                ))}
              </ul>
            </div>
            <div className="l-card-photo" data-ground="dark" data-card-photo>
              <Photo name={photo} sizes="(min-width: 900px) 46vw, 96vw" />
              <View />
            </div>
          </article>
        </div>
      ))}
    </section>
  )
}
