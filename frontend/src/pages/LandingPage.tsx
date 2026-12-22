import { useLayoutEffect, useRef } from 'react'
import '@fontsource-variable/manrope'
import { AiSteps } from '@/components/landing/AiSteps'
import { Closing } from '@/components/landing/Closing'
import { Compare } from '@/components/landing/Compare'
import { Desks } from '@/components/landing/Desks'
import { Hero } from '@/components/landing/Hero'
import { Journey } from '@/components/landing/Journey'
import { LandingFaq } from '@/components/landing/LandingFaq'
import { LandingFooter } from '@/components/landing/LandingFooter'
import { useLandingMotion } from '@/components/landing/motion/useLandingMotion'
import { ScrollLine } from '@/components/landing/ScrollLine'
import { ToTop } from '@/components/landing/ToTop'
import { TopBar } from '@/components/landing/TopBar'
import '@/components/landing/landing.css'

/** The public landing page. It brings its own bar, footer and scrollbar, so it stands outside SiteShell. */
export function LandingPage() {
  const root = useRef<HTMLDivElement>(null)
  useLandingMotion(root)
  // A shared link to a section lands there. It runs after the motion gate, which sets the page's full length.
  useLayoutEffect(() => {
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
  }, [])
  return (
    <div data-landing ref={root} tabIndex={-1}>
      <TopBar />
      <main>
        <Hero />
        <Compare />
        <Journey />
        <AiSteps />
        <Desks />
        <LandingFaq />
        <Closing />
      </main>
      <LandingFooter />
      <ToTop />
      <ScrollLine />
    </div>
  )
}
