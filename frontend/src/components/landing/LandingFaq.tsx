import { ChevronDown } from 'lucide-react'
import { Accordion } from 'radix-ui'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

const QUESTIONS: { q: string; a: string[] }[] = [
  {
    q: 'What Is Mortar?',
    a: [
      'Mortar is an internal operations tool for a property developer’s sales, loan and legal staff. It tracks every unit booking from the booking fee to the Sale & Purchase Agreement: the point where a unit is actually sold.',
      'Bookings stall quietly, a rejected loan, a missing payslip, a buyer gone quiet, while the unit sits off the market. Mortar keeps one shared case record and surfaces every stall for a person to chase.'
    ]
  },
  {
    q: 'When Does A Booking Land On Today?',
    a: [
      'When it goes quiet. A live booking with no confirmed evidence for ten days is treated as stalled: its stage pill reads Unknown, the blocker is named in plain words, and the Today list holds it for the right desk.',
      'The limits are defaults listed on the forecast page’s assumptions panel: placeholders to calibrate on company data. Mortar AI suggests the next action and owner for each stalled case.'
    ]
  },
  {
    q: 'What Does Mortar AI Do?',
    a: [
      'Mortar AI reads your messages for you. Paste a buyer’s or banker’s message, English, Malay, Chinese or Manglish, and it proposes what happened, such as Documents Requested for a payslip, with a probability and a confidence. It also suggests next actions on Today and ranks the staff playbooks by fit.',
      'Mortar AI only proposes. A person confirms, disputes or dismisses every suggestion before it moves a case, and anything under 60% confidence is flagged Needs Review. The forecast is calculated from recorded case outcomes.'
    ]
  },
  {
    q: 'How Does The Forecast Work?',
    a: [
      'It counts signed eSPAs, not bookings. A booking is a promise; only a signed eSPA, with 10% of the price due on signing, makes the unit sold. The headline is expected signings within 30 days of booking, with a range around it.',
      'Each live booking is weighted by its stage and financing risk, the stage conversion rates and their sample sizes sit beside the figure, and an accuracy check against the book’s own history is on the same page.'
    ]
  }
]

export function LandingFaq() {
  return (
    <section
      aria-labelledby="faq-title"
      className="mx-auto w-[min(100%_-_2*clamp(20px,4vw,48px),1240px)] rounded-v2-xl bg-v2-shell px-6 py-16 sm:px-10 lg:py-24"
    >
      <div data-reveal className="grid grid-cols-1 items-start gap-6 min-[900px]:grid-cols-[1fr_2fr]">
        <div>
          <h2 id="faq-title">Frequently Asked Questions</h2>
          <Button asChild variant="link" className="mt-4">
            <Link to="/faq">View All Questions</Link>
          </Button>
        </div>
        <Accordion.Root
          type="single"
          collapsible
          className="divide-y divide-v2-hairline rounded-v2-lg bg-v2-surface shadow-v2-card"
        >
          {QUESTIONS.map(({ q: question, a: paragraphs }) => (
            <Accordion.Item key={question} value={question}>
              <Accordion.Header>
                <Accordion.Trigger asChild>
                  <Button
                    variant="ghost"
                    className="group h-auto w-full justify-between rounded-v2-lg px-6 py-5 text-left text-[17px] leading-6 tracking-[-0.01em] whitespace-normal"
                  >
                    {question}
                    <ChevronDown aria-hidden="true" className="group-data-[state=open]:rotate-180" />
                  </Button>
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Content className="v2-body space-y-3 px-6 pb-6 text-v2-text-secondary">
                {paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </Accordion.Content>
            </Accordion.Item>
          ))}
        </Accordion.Root>
      </div>
    </section>
  )
}
