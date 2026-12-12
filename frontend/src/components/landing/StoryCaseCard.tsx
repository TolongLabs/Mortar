import { profileForPersona } from '@mortar/core'
import { Check } from 'lucide-react'
import { AvatarPhoto } from '@/components/people/StaffIdentity'
import { RoleTag } from '@/components/landing/RoleTag'
import { StatusPill, SuggestionCard } from '@/components/v2/Card'
import { FOCUS_UNIT } from './tower/towerCells'

const suggestion = 'Call the banker for the decision date.'

export function StoryCaseCard() {
  return (
    <figure
      data-case-card
      className="relative w-full max-w-sm space-y-4 rounded-v2-lg bg-v2-surface p-4 shadow-v2-card"
    >
      <div>
        <p className="font-v2-mono text-[13px] leading-[18px]">{FOCUS_UNIT}</p>
        <p className="text-[13px] text-v2-text-secondary">BK-9001 · Lim Wei Keat</p>
      </div>
      <p className="text-[17px] leading-6 font-medium">Bank Has Not Decided After 10 Working Days</p>
      <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
        <span className="relative">
          <span data-case-status-from>
            <StatusPill tone="info">With Bank</StatusPill>
          </span>
          <span data-case-status-to aria-hidden="true" className="absolute inset-0 opacity-0">
            <StatusPill tone="signed">SPA Signed</StatusPill>
          </span>
        </span>
        12 Days With Bank
      </div>
      <SuggestionCard
        suggestion={
          <span data-case-line>
            {suggestion.split(' ').map((word, index) => (
              <span data-word key={`${index}-${word}`}>
                {index > 0 ? ' ' : ''}
                {word}
              </span>
            ))}
          </span>
        }
        reason={
          <span className="flex flex-wrap items-center gap-2">
            <AvatarPhoto profile={profileForPersona('loan-admin')} size={24} />
            Tan Mei Ling
            <RoleTag desk="loan" />
          </span>
        }
      />
      <span
        data-case-confirm
        className="inline-flex items-center gap-2 rounded-full bg-v2-shell px-3 py-2 text-xs font-medium"
      >
        <Check aria-hidden="true" className="size-4" />
        Confirmed By Mei Ling
      </span>
      <figcaption className="sr-only">An example case. These figures are illustrative.</figcaption>
    </figure>
  )
}
