import { useLandingMotion } from '@/components/landing/motion/useLandingMotion'
import { useRef } from 'react'
import { LandingHero } from '@/components/landing/LandingHero'
import { Story } from '@/components/landing/Story'
import { Desks } from '@/components/landing/Desks'
import { Pricing } from '@/components/landing/Pricing'
import { LandingFaq } from '@/components/landing/LandingFaq'
import { Closing } from '@/components/landing/Closing'
import '@/components/landing/landing.css'

export function LandingPage() {
  const rootRef = useRef<HTMLElement>(null)
  useLandingMotion(rootRef)
  return (
    <main data-landing ref={rootRef} className="flow-root bg-v2-canvas font-v2-sans text-v2-text">
      <LandingHero />
      <Story />
      <Desks />
      <Pricing />
      <LandingFaq />
      <Closing />
    </main>
  )
}
