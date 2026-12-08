/**
 * FAQ route.
 * Plain answers for staff and reviewers: what Mortar is, who uses it, how the
 * labels, Jev and the forecast behave, and what is still theatre. Sits inside
 * SiteShell, which carries the bar and the fold-over footer, so the page is
 * only the title block and the question list.
 */

const FAQS: { question: string; answer: string[] }[] = [
  {
    question: 'What Is Mortar?',
    answer: [
      'Mortar is an internal operations tool for a Malaysian property developer. It tracks every unit booking from the paid deposit to a signed Sale & Purchase Agreement (SPA).',
      'Bookings stall quietly, a rejected loan, a missing payslip, a buyer gone quiet, while the unit sits off the market. Mortar keeps one shared booking record and surfaces every stall for a person to chase. This is a prototype: everything in it runs on simulated data.'
    ]
  },
  {
    question: 'Who Uses Mortar, And Where Does Each Role Start?',
    answer: [
      'Four staff roles, chosen as named demo profiles on the sign-in page or switched in the header. Each persona sees only its own pages. Sales Admin: Today (home), Sales Chart, Bookings, Add Bookings, Forecast, Settings. Loan Admin: Bookings (home), Today, Sales Chart, Forecast, Settings. Legal Admin: Legal (home), Today, Sales Chart, Bookings, Forecast, Settings. Manager: Today (home), Team, Sales Chart, Bookings, Legal, Add Bookings, Forecast, Settings. Switching persona in the top bar opens that persona’s home.',
      'Today lists stalled bookings, with the ones awaiting a person’s review first; each card names the blocker, the one next step and who owns it. A sales admin sees only the bookings they took; loan and legal admins see only cases currently assigned to them or with an open task assigned to them; and the Manager sees everything.',
      'The Bookings page’s strip, Who Holds Each Booking, filters the table by Buyer, Bank, Solicitor, Signed or Us. Clicking any booking opens a case panel where you can record what happened.'
    ]
  },
  {
    question: 'Is The Data Real?',
    answer: [
      'No. Every booking, buyer, banker, bank and law firm is invented, and every screen carries a Simulated Data badge with its seed and as-of date. A seeded generator produces the bookings, calibrated on public Malaysian figures, Bank Negara Malaysia loan tables, REHDA survey results, and an anonymous practitioner survey of eight industry respondents. Nothing shown is a real person, a real file or a real result.'
    ]
  },
  {
    question: 'What Do The Stage And Risk Labels Mean?',
    answer: [
      'Stage labels read Booked, With Bank, Loan Approved, Loan Agreement, Disbursed, SPA Signed, Cancelled, Lapsed. A live booking with no confirmed evidence for ten days reads Unknown instead of pretending progress.',
      'The risk chip, Low Risk, Medium Risk or High Risk, flags financing strain: the buyer’s monthly commitments plus the new instalment, measured against the industry guide of 40% of gross income (Association of Banks in Malaysia, 2017), with the loan capped at a 70% margin from the buyer’s third home (Bank Negara Malaysia, 2010). The chip is a prompt to check early: the bank makes the real credit decision.'
    ]
  },
  {
    question: 'When Does A Booking Land On Today?',
    answer: [
      'When it stalls. Mortar states the reason in plain words: no confirmed evidence for seven days, a requested document outstanding for five, an application undecided past the industry’s two-to-nine-working-day decision window (Association of Banks in Malaysia, 2017), or a disputed event still awaiting review. Some cannot wait a week: a confirmed buyer concern, a rejection that leaves no bank deciding and a confirmed valuation shortfall land the same day, and an SPA appointment that passes unsigned lands the next working day.',
      'The limits are defaults listed on the forecast page’s assumptions panel: placeholders to calibrate on company data. Mortar AI suggests the next action and owner for each stalled booking.'
    ]
  },
  {
    question: 'What Is The Sales Chart?',
    answer: [
      'Every unit of the project on one page, coloured by how far its booking has got: Available, In Progress, Loan Approved, Needs Action, Release Review or SPA Signed. It is the floor-by-unit chart a sales gallery keeps, joined to the loan and legal evidence Mortar holds. The figures above it read Units Booked beside SPA Signed, because booked is not sold.',
      'The Building view stands the blocks up in 3D; the Grid lays them out flat and works by keyboard. Loan Approved, No SPA Appointment lights the bookings with a recorded loan approval and no appointment; Legal checks what still blocks signing. Clicking a unit shows its overview, and Open Case opens a unit on your own desk; a unit on another desk names whose desk to ask. Release Review is a flag for a person: Mortar never cancels a booking.'
    ]
  },
  {
    question: 'What Does Mortar AI Do?',
    answer: [
      'Mortar AI reads your messages for you. Paste a buyer’s or banker’s message, English, Malay, Chinese or Manglish, and it proposes what happened, such as Documents Requested for a payslip, with a probability and a confidence. It also suggests next actions on Today and ranks the staff playbooks by fit.',
      'Ask Mortar AI, the sparkle button in the top bar, answers questions about your bookings from Mortar’s own data, can read a photo of a letter, never changes anything, and says when the data does not hold the answer.',
      'Mortar AI only proposes. A person confirms, disputes or dismisses every suggestion before it moves a booking, and anything under 60% confidence is flagged Needs Review. The forecast is calculated from recorded case outcomes: the practitioners we surveyed wanted AI on document checks and next actions, not on conversion.'
    ]
  },
  {
    question: 'Where Does The Data Come From, And How Is It Refreshed?',
    answer: [
      'In this prototype, from the seeded simulation: no files are loaded. Add Bookings is the placeholder for the real intake: the bookings spreadsheet the team already exports, refreshed whenever a new export lands. Today is a daily tool, so a daily refresh is the working assumption.',
      'For the demo, Settings can add the example dataset to an empty account or remove it again. Removing it wipes every example booking and everything on it; the bookings you created yourself stay.'
    ]
  },
  {
    question: 'How Does The Forecast Work?',
    answer: [
      'It counts signed SPAs, not bookings. A booking is a promise; only a signed SPA, with 10% of the price due on signing, makes the unit sold. The headline is expected signings within 30 days of booking, with a range around it.',
      'Each live booking gets a chance of signing from how resolved bookings at the same stage actually converted, and the chances add up to the headline. The accuracy check under How This Is Counted runs the same method 30 days back and sets what it expected beside what happened, including where it was over-confident. It runs on simulated history, so it tests the method, not how the business behaves.'
    ]
  },
  {
    question: 'Why Is There No Real Sign-In?',
    answer: [
      'Because there is nothing to protect: the prototype holds only synthetic data. The sign-in page is theatre: the email and password fields are disabled, you pick a named demo profile with a signed server session, and Sign In As Guest drops you on that role’s home page. Real accounts and single sign-on are on the production roadmap.'
    ]
  }
]

/** Renders the FAQ page: title block and the question list. */
export function FaqPage() {
  return (
    <main className="app-canvas min-h-dvh">
      <div className="mx-auto flex w-full max-w-[720px] flex-col px-6 pt-[calc(var(--site-bar-h)+56px)] pb-16 min-[900px]:pt-[calc(var(--site-bar-h)+80px)]">
        <div className="flex flex-col gap-4 text-center">
          <p className="text-[11px] leading-[14px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            FAQ
          </p>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-foreground">Frequently Asked Questions</h1>
          <p className="text-muted-foreground">
            What Mortar Is, Who It Is For, And How To Read It. Every Answer Describes The Prototype, Which Runs On
            Simulated Data.
          </p>
        </div>
        <div className="mt-10 flex flex-col divide-y divide-border border-y border-border">
          {FAQS.map((item) => (
            <section key={item.question} className="flex flex-col gap-2 py-6">
              <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">{item.question}</h2>
              {item.answer.map((paragraph) => (
                <p key={paragraph} className="text-sm leading-6 text-muted-foreground">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>
      </div>
    </main>
  )
}
