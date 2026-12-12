import { profileForPersona } from '@mortar/core'
import { DESK_OF_PERSONA } from '@/components/people/RoleLabel'
import { AvatarPhoto } from '@/components/people/StaffIdentity'
import { RoleTag } from '@/components/landing/RoleTag'

const desks = [
  ['sales-admin', 'Chases buyers for documents.'],
  ['loan-admin', 'Keeps bank decisions moving.'],
  ['legal-admin', 'Gets the SPA signed.'],
  ['manager', 'Sees every stall and its owner.']
] as const

function lazyAvatar(card: HTMLElement | null) {
  card?.querySelector('img')?.setAttribute('loading', 'lazy')
}

export function Desks() {
  return (
    <section data-desks className="mx-2 rounded-v2-xl bg-v2-tint-lavender px-4 py-16 sm:mx-4 sm:px-6 lg:py-24">
      <div data-reveal className="mx-auto max-w-6xl">
        <h2 className="mb-6">One Record, Four Desks</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {desks.map(([persona, line]) => {
            const profile = profileForPersona(persona)
            return (
              <article
                data-desk
                key={persona}
                ref={lazyAvatar}
                className="flex flex-col items-start gap-3 rounded-v2-lg bg-v2-surface p-6 shadow-v2-card"
              >
                <AvatarPhoto profile={profile} size={48} />
                <h3 className="text-[17px] leading-6 font-medium">{profile.name}</h3>
                <RoleTag desk={DESK_OF_PERSONA[persona]} />
                <p className="v2-body text-v2-text-secondary">{line}</p>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
