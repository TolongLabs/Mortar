import { Accordion } from 'radix-ui'

const QUESTIONS = [
  [
    'What does Mortar do?',
    'It keeps every booking moving until the Sale and Purchase Agreement is signed. It shows what is stuck, whose move it is, and what to do next.'
  ],
  [
    'Does the AI change records by itself?',
    'No. Mortar AI only suggests, and a person approves each suggestion. Mortar files a paper by itself only when the match is clear, and staff can undo that for 24 hours.'
  ],
  [
    'Where do the papers come from?',
    'Buyers and banks send them the way they do today. Staff upload the file or paste the message, and Mortar finds the booking it belongs to.'
  ],
  [
    'How does the forecast work?',
    'It counts signed agreements, not bookings. Each live booking is weighed by how past bookings at the same stage turned out, with an accuracy check beside the figure.'
  ]
] as const

export function LandingFaq() {
  return (
    <section id="faq" className="l-wrap l-faq" aria-labelledby="landing-faq">
      <h2 id="landing-faq" className="l-title" data-words>
        FAQ.
      </h2>
      <Accordion.Root type="single" collapsible defaultValue={QUESTIONS[0][0]} className="l-faq-card" data-rise>
        {QUESTIONS.map(([question, answer]) => (
          <Accordion.Item key={question} value={question} className="l-faq-item">
            <Accordion.Header>
              <Accordion.Trigger>
                {question}
                <span aria-hidden="true" className="l-plus" />
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Content>
              <p>{answer}</p>
            </Accordion.Content>
          </Accordion.Item>
        ))}
      </Accordion.Root>
    </section>
  )
}
