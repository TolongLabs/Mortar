import { DEMO_PROFILES, type StaffProfile } from '@mortar/core'
import { Check } from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import type { TowerCell } from '@/components/landing/tower/towerCells'
import { DESK_OF_PERSONA } from '@/components/people/RoleLabel'
import { AvatarPhoto } from '@/components/people/StaffIdentity'
import { RoleTag } from '@/components/landing/RoleTag'

const lines = {
  'sales-admin': 'Chases buyers for documents.',
  'loan-admin': 'Keeps bank decisions moving.',
  'legal-admin': 'Gets the SPA signed.',
  manager: 'Sees every stall and its owner.'
}

export function lightsCell(profile: StaffProfile, cell: TowerCell) {
  switch (profile.persona) {
    case 'sales-admin':
      return cell.owner === profile.name
    case 'loan-admin':
      return cell.state === 'bank'
    case 'legal-admin':
      return cell.state === 'booked'
    case 'manager':
      return cell.state === 'watch' || cell.state === 'risk'
  }
}

type Props = {
  value: string
  onChange: (id: string) => void
  onPreview: (id: string | null) => void
}

export function ProfileChooser({ value, onChange, onPreview }: Props) {
  return (
    <RadioGroup.Root
      aria-labelledby="desk-title"
      aria-describedby="desk-scope"
      value={value}
      onValueChange={onChange}
      className="grid gap-2"
    >
      {DEMO_PROFILES.map((profile) => {
        const { id, name, persona } = profile
        return (
          <RadioGroup.Item
            key={id}
            value={id}
            aria-labelledby={`${id}-name ${id}-role`}
            aria-describedby={`${id}-line`}
            onMouseEnter={() => onPreview(id)}
            onMouseLeave={() => onPreview(null)}
            onFocus={() => onChange(id)}
            className="flex min-h-18 items-center gap-2 rounded-v2-lg bg-v2-surface px-3 text-left shadow-v2-card transition-[background-color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-out)] hover:bg-v2-hover data-[state=checked]:hover:bg-v2-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-v2-focus data-[state=checked]:shadow-v2-raised [@media(max-height:720px)]:min-h-14"
          >
            <AvatarPhoto profile={profile} size={48} className="[@media(max-height:720px)]:size-9!" />
            <span className="flex-1">
              <span className="flex flex-wrap items-center gap-x-2 text-[15px] font-medium">
                <span id={`${id}-name`}>{name}</span>
                <span id={`${id}-role`} className="flex">
                  <RoleTag desk={DESK_OF_PERSONA[persona]} />
                </span>
              </span>
              <span id={`${id}-line`} className="block text-[13px] leading-5 text-v2-text-secondary">
                {lines[persona]}
              </span>
            </span>
            <RadioGroup.Indicator
              forceMount
              className="grid size-5 shrink-0 place-items-center rounded-full bg-v2-primary text-v2-on-primary ease-[var(--ease-out)] data-[state=unchecked]:opacity-0 motion-safe:data-[state=checked]:transition-opacity data-[state=checked]:duration-[var(--motion-fast)]"
            >
              <Check aria-hidden="true" size={14} />
            </RadioGroup.Indicator>
          </RadioGroup.Item>
        )
      })}
    </RadioGroup.Root>
  )
}
