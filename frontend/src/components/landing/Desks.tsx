import { profileForPersona } from '@mortar/core'
import { DESK_LABELS, DESK_OF_PERSONA } from '@/components/people/RoleLabel'
import { avatarSrc } from '@/components/people/StaffIdentity'
import { Lines } from './Compare'

const DESKS = [
  { persona: 'sales-admin', tint: '#ddf2ee', line: 'Keeps buyers moving and papers coming in.' },
  { persona: 'loan-admin', tint: '#eef0d5', line: 'Gets a decision out of every bank.' },
  { persona: 'legal-admin', tint: '#ece7fb', line: 'Brings the signing date forward.' },
  { persona: 'manager', tint: '#f8e3ee', line: 'Sees every stall, and who owns it.' }
] as const

export function Desks() {
  return (
    <section id="the-team" className="l-team" aria-labelledby="landing-team">
      <div className="l-team-block" data-ground="coral" data-team>
        <h2 id="landing-team" className="l-display" data-words>
          <Lines of={['One record.', 'Four desks.']} />
        </h2>
        <div className="l-desks">
          {DESKS.map(({ persona, tint, line }) => {
            const profile = profileForPersona(persona)
            return (
              <article key={persona} className="l-desk" data-ground="light" data-desk>
                <span className="l-face" style={{ background: tint }}>
                  <img src={avatarSrc(profile)} alt="" loading="lazy" decoding="async" draggable={false} />
                </span>
                <div>
                  <h3>{profile.name}</h3>
                  <p className="l-desk-role">{DESK_LABELS[DESK_OF_PERSONA[persona]]}</p>
                  <p className="l-desk-line">{line}</p>
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
