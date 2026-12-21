import { Link, useLocation } from 'react-router-dom'
import { MortarMark } from '@/components/brand/MortarMark'

type FooterLink = { label: string; to: string; external?: boolean }

const FIGMA_URL =
  'https://www.figma.com/design/CTy3FDK15W2QLQmB3h5f1I/Mortar-Design-System?node-id=0-1&t=BmfrHmxUj0uuvRDc-1'
const GITHUB_URL = 'https://github.com/NexTechnologies-MY/mortar'

/** The footer's link inventory, grouped into the columns it renders. */
const LINK_COLUMNS: { heading: string; links: FooterLink[] }[] = [
  {
    heading: 'Product',
    links: [
      { label: 'Chase List', to: '/chase' },
      { label: 'Bookings', to: '/bookings' },
      { label: 'Legal', to: '/legal' },
      { label: 'Forecast', to: '/forecast' }
    ]
  },
  {
    heading: 'Company',
    links: [
      { label: 'FAQ', to: '/faq' },
      { label: 'Dashboard', to: '/chase' },
      { label: 'Design', to: FIGMA_URL, external: true }
    ]
  },
  {
    heading: 'Code',
    links: [{ label: 'GitHub', to: GITHUB_URL, external: true }]
  }
]

/** Renders one column's link, as an anchor when it leaves the app. */
function FooterLinkItem({ link }: { link: FooterLink }) {
  const className =
    'inline-flex min-h-6 items-center text-[13px] leading-[18px] text-v2-text-secondary hover:text-v2-text focus-visible:text-v2-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-v2-focus motion-safe:transition-colors motion-safe:duration-[var(--motion-fast)] motion-safe:ease-v2-out'

  return (
    <li>
      {link.external ? (
        <a href={link.to} target="_blank" rel="noopener noreferrer" className={className}>
          {link.label}
        </a>
      ) : (
        <Link to={link.to} className={className}>
          {link.label}
        </Link>
      )}
    </li>
  )
}

/** Renders the footer's inner content: brand cell, then the link columns. */
export function AppFooter() {
  const year = new Date().getFullYear()
  const { pathname } = useLocation()

  return (
    <div className="pt-9">
      <div className="mx-auto grid w-[min(100%_-_2*clamp(20px,4vw,48px),1240px)] grid-cols-1 gap-x-4 gap-y-6 min-[360px]:grid-cols-3 min-[720px]:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))] min-[720px]:gap-x-8 min-[720px]:pb-11">
        <div className="col-span-full flex flex-col items-start gap-2 text-[13px] leading-[18px] text-v2-text-secondary min-[720px]:col-span-1">
          <Link
            to="/"
            aria-label="Mortar home"
            className="inline-flex items-center gap-2 text-[17px] leading-[22px] font-bold tracking-[-0.01em] text-v2-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-v2-focus"
          >
            <MortarMark size={28} />
            Mortar
          </Link>
          <p>© {year} Mortar</p>
          <p className="max-w-[40ch]">A booking is a promise. The signed SPA is the sale.</p>
        </div>
        {LINK_COLUMNS.map((column) => (
          <nav key={column.heading} aria-label={column.heading} className="min-w-0">
            <p className="mb-2 text-sm leading-5 font-medium tracking-[-0.005em]">{column.heading}</p>
            <ul>
              {column.links.map((link) => (
                <FooterLinkItem key={link.label} link={link} />
              ))}
            </ul>
          </nav>
        ))}
      </div>
      {pathname === '/' ? (
        // Only the top half of the wordmark shows: the clip box is half its line height, so the page ends mid-letter.
        <div aria-hidden="true" className="h-[calc(24vw*0.45)] overflow-hidden">
          <p
            data-poster-word
            className="text-center text-[24vw] leading-[0.9] font-bold tracking-[-0.05em] text-v2-text select-none"
          >
            Mortar
          </p>
        </div>
      ) : null}
    </div>
  )
}
