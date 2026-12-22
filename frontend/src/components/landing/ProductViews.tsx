import type { ReactNode } from 'react'
import { profileForPersona } from '@mortar/core'
import { cn } from '@/lib/utils'
import { FOCUS_UNIT } from './Hero'
import './product-views.css'

/**
 * The five product views on the story cards. Each is built from real text, sizes itself to its photo with container
 * queries, and fills in row by row as its card lands: [data-fill] marks a row, [data-pop] a small chip and [data-bar]
 * a bar that grows.
 */
function View({ name, className, children }: { name: string; className?: string; children: ReactNode }) {
  return (
    <figure className="pv" data-view={name}>
      <div className={cn('pv-in', className)}>{children}</div>
      <figcaption className="sr-only">Sample data from a demo project.</figcaption>
    </figure>
  )
}

const PAPERS = [
  ['IC Copy', true],
  ['Bank Statement', true],
  ['Payslip', false],
  ['EPF Statement', false],
  ['Employment Letter', false],
  ['Tax Form', false]
] as const

export function PapersView() {
  return (
    <View name="papers">
      <div className="pv-row">
        <div>
          <p className="pv-h2">Gin Tan Jia Yi</p>
          <p className="pv-note">{FOCUS_UNIT} · Aster Heights</p>
        </div>
        <p className="pv-h2">
          {PAPERS.filter(([, filed]) => filed).length} of {PAPERS.length}
        </p>
      </div>
      <div className="pv-progress" aria-hidden="true">
        {PAPERS.map(([paper, filed]) => (
          <span key={paper}>{filed && <i data-bar="x" />}</span>
        ))}
      </div>
      <ul className="pv-papers">
        {PAPERS.map(([paper, filed]) => (
          <li key={paper} className="pv-row" data-fill>
            {paper}
            <span className={cn('pv-status', filed && 'pv-status-filed')} data-pop>
              {filed ? 'On File' : 'Needed'}
            </span>
          </li>
        ))}
      </ul>
    </View>
  )
}

const QUIET_DAYS = 10

export function BankView() {
  return (
    <View name="bank">
      <p className="pv-h1">Apex Bank has not decided</p>
      <div className="pv-days" data-fill>
        <span className="pv-huge">{QUIET_DAYS}</span>
        <span>
          working days
          <br />
          without an answer
        </span>
      </div>
      <div className="pv-daybar" aria-hidden="true">
        {Array.from({ length: QUIET_DAYS }, (_, day) => (
          <span key={day} style={{ opacity: 0.25 + day * 0.076 }}>
            <i data-bar="x" />
          </span>
        ))}
      </div>
      <div className="pv-suggest" data-fill>
        <p className="pv-ai">Mortar AI suggests</p>
        <p>Call Kelvin Teo at Apex Bank. Ask for a decision date.</p>
      </div>
      <p className="pv-row pv-owner" data-fill>
        <b>{profileForPersona('loan-admin').name}</b>
        <span>Loan Admin</span>
      </p>
    </View>
  )
}

const TASK = [
  ['For', 'Nurul Aina'],
  ['Booking', 'BK-9009'],
  ['Due', '23 Dec 2026']
] as const

export function ApprovalView() {
  return (
    <View name="approval">
      <p className="pv-ask" data-fill>
        Add a task to call Gin about the missing papers tomorrow
      </p>
      <div className="pv-proposal" data-fill>
        <p className="pv-ai">Mortar AI wants to add a task</p>
        <p className="pv-h1">Call Gin about the missing papers</p>
        <dl>
          {TASK.map(([term, value]) => (
            <div key={term} className="pv-row" data-fill>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="pv-buttons">
          <span className="pv-yes" data-pop>
            Approve
          </span>
          <span data-pop>Dismiss</span>
        </div>
      </div>
    </View>
  )
}

const WAITING = [
  ['Muhammad Danial', 'B-15-05', 12],
  ['Dinesh Pillai', 'C-09-03A', 11],
  ['Chen Jia Hao', 'A-23A-02', 8],
  ['Lau Tze Kin', 'B-28-08', 1]
] as const

export function SigningView() {
  return (
    <View name="signing">
      <p className="pv-h1">Approved, no signing date</p>
      <p className="pv-sub">Longest wait first</p>
      <ul className="pv-waiting">
        {WAITING.map(([buyer, unit, days]) => (
          <li key={unit} className="pv-row" data-fill>
            <span>
              <b>{buyer}</b>
              <span className="pv-code">{unit}</span>
            </span>
            <span className={cn('pv-wait', days > 10 && 'pv-late')} data-pop>
              {days} {days === 1 ? 'day' : 'days'}
            </span>
          </li>
        ))}
      </ul>
    </View>
  )
}

const WEEKS = [
  ['22 Dec', 0],
  ['29 Dec', 2.2],
  ['5 Jan', 3],
  ['12 Jan', 5.2],
  ['19 Jan', 1.5]
] as const
const PEAK = Math.max(...WEEKS.map(([, signings]) => signings))

export function ForecastView() {
  return (
    <View name="forecast">
      <dl className="pv-figures">
        <div data-fill>
          <dt>Expected signings</dt>
          <dd>12</dd>
        </div>
        <div data-fill>
          <dt>Likely range</dt>
          <dd>9 to 15</dd>
        </div>
      </dl>
      <ul className="pv-weeks">
        {WEEKS.map(([week, signings]) => (
          <li key={week}>
            <span className="pv-week-count" data-pop>
              {signings.toFixed(1)}
            </span>
            <i
              data-bar="y"
              className={cn(signings === PEAK && 'pv-peak')}
              style={{ '--share': signings / PEAK } as React.CSSProperties}
            />
            <span>{week}</span>
          </li>
        ))}
      </ul>
    </View>
  )
}
