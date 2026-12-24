import { DEMO_PROFILES, type Booking } from '@mortar/core'
import { DESK_OF_PERSONA, type Desk } from '@/components/people/RoleLabel'
import { AvatarPhoto, RoleBadge } from '@/components/people/StaffIdentity'
import { WidgetCard, StatusPill } from '@/components/v2/Card'

export function PersonInitials({ name, size = 32 }: { name: string; size?: 24 | 32 | 48 }) {
  const initials = name
    .split(/\s+/)
    .filter((part) => /^\p{L}/u.test(part))
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
  return (
    <span
      aria-hidden="true"
      className="inline-grid shrink-0 place-items-center rounded-full bg-v2-tint-lavender text-xs font-medium text-v2-link"
      style={{ width: size, height: size }}
    >
      {initials.toUpperCase()}
    </span>
  )
}

export function StaffAvatar({ name, desk, size = 32 }: { name: string; desk: Desk; size?: 24 | 32 }) {
  const profile = DEMO_PROFILES.find((person) => person.name === name && DESK_OF_PERSONA[person.persona] === desk)
  return profile ? <AvatarPhoto profile={profile} size={size} /> : <PersonInitials name={name} size={size} />
}

export function AssignedTeam({ booking }: { booking: Booking }) {
  const staff = [
    { name: booking.salesOwner, desk: 'sales' },
    { name: booking.loanOwner, desk: 'loan' },
    { name: DEMO_PROFILES.find((person) => person.persona === 'legal-admin')?.name, desk: 'legal' }
  ] as const

  return (
    <WidgetCard title="Assigned Team" index={1}>
      <ul className="space-y-3">
        {staff.map(
          ({ name, desk }) =>
            name && (
              <li key={desk} className="flex flex-wrap items-center gap-2 text-sm">
                <StaffAvatar name={name} desk={desk} />
                <span className="min-w-0 flex-1">{name}</span>
                <RoleBadge desk={desk} />
              </li>
            )
        )}
        {booking.legalFirm && (
          <li className="flex flex-wrap items-center gap-2 text-sm">
            <PersonInitials name={booking.legalFirm} />
            <span className="min-w-0 flex-1">{booking.legalFirm}</span>
            <StatusPill tone="neutral">Solicitor</StatusPill>
          </li>
        )}
      </ul>
    </WidgetCard>
  )
}
