/**
 * v2 staff identity: the Avatar Photo (a demo profile's generated head on its
 * role tint) and the Role Badge (the role's word on its tint). Role colours are
 * identity, never state, and only these two read them (docs/DESIGN.md, Role
 * Colours). Buyers, bankers and solicitors use initials, never these.
 */

import { BriefcaseBusiness, UserRound } from 'lucide-react'
import type { StaffProfile } from '@mortar/core'
import { cn } from '@/lib/utils'
import { DESK_LABELS, DESK_OF_PERSONA, type Desk } from './RoleLabel'

const ROLE_TINT: Record<Desk, string> = {
  sales: 'bg-v2-sales-bg text-v2-sales-fg',
  loan: 'bg-v2-loan-bg text-v2-loan-fg',
  legal: 'bg-v2-legal-bg text-v2-legal-fg',
  manager: 'bg-v2-manager-bg text-v2-manager-fg'
}

/** `/avatars/nurul-aina.webp` for Nurul Aina. */
export function avatarSrc(profile: StaffProfile) {
  return `/avatars/${profile.name.toLowerCase().replace(/\s+/g, '-')}.webp`
}

export function AvatarPhoto({
  profile,
  size = 32,
  className
}: {
  profile: StaffProfile
  size?: 24 | 32 | 36 | 48 | 64
  className?: string
}) {
  const desk = DESK_OF_PERSONA[profile.persona]
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        'relative inline-flex shrink-0 overflow-hidden rounded-full border-v2-surface',
        size <= 24 ? 'border' : 'border-2',
        ROLE_TINT[desk],
        className
      )}
    >
      <img
        src={avatarSrc(profile)}
        alt=""
        draggable={false}
        className="absolute left-[-8.14%] top-[-4.65%] size-[116.28%] max-w-none"
      />
    </span>
  )
}

export function RoleBadge({ desk, className }: { desk: Desk; className?: string }) {
  const Icon = desk === 'manager' ? BriefcaseBusiness : UserRound
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[12px] font-medium leading-4',
        ROLE_TINT[desk],
        className
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {DESK_LABELS[desk]}
    </span>
  )
}
