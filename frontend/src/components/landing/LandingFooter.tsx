import { Link } from 'react-router-dom'
import { MortarMark } from '@/components/brand/MortarMark'
import { DESIGN_URL, GITHUB_URL } from '@/components/layout/siteLinks'
import { Roll } from './Action'
import { Lines } from './Compare'

const COLUMNS = [
  {
    heading: 'Product',
    links: [
      ['Mortar AI', '/ai'],
      ['Bookings', '/bookings'],
      ['Sales Chart', '/sales-chart'],
      ['Forecast', '/forecast']
    ]
  },
  {
    heading: 'Company',
    links: [
      ['FAQ', '/faq'],
      ['Design', DESIGN_URL]
    ]
  },
  { heading: 'Code', links: [['GitHub', GITHUB_URL]] }
]

export function LandingFooter() {
  return (
    <footer className="l-footer" data-footer>
      <div className="l-arc" aria-hidden="true" data-ground="coral" />
      <div className="l-footer-card" data-ground="light" data-footer-card>
        <div>
          <p className="l-footer-brand">
            <span aria-hidden="true">
              <MortarMark />
            </span>
            Mortar
          </p>
          <p className="l-footer-line">
            <Lines of={['A booking is a promise.', 'The signed SPA is the sale.']} />
          </p>
        </div>
        <div className="l-footer-links">
          {COLUMNS.map(({ heading, links }) => (
            <nav key={heading} aria-label={heading}>
              <h3>{heading}</h3>
              <ul>
                {links.map(([label, to]) => (
                  <li key={label}>
                    {to.startsWith('/') ? (
                      <Link to={to}>
                        <Roll>{label}</Roll>
                      </Link>
                    ) : (
                      <a href={to} target="_blank" rel="noopener noreferrer">
                        <Roll>{label}</Roll>
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="l-wordmark" aria-hidden="true" data-wordmark>
          {Array.from('Mortar', (letter, index) => (
            <span key={index} data-letter>
              {letter}
            </span>
          ))}
        </p>
      </div>
    </footer>
  )
}
