import { profileFor } from '@mortar/core'
import { type FormEvent, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { MortarMark } from '@/components/brand/MortarMark'
import { TowerPane } from '@/components/sign-in/tower3d/TowerPane'
import { lightsCell, ProfileChooser } from '@/components/sign-in/ProfileChooser'
import { Button } from '@/components/ui/button'
import { PERSONAS, usePersona } from '@/lib/persona'
import { ensureSession } from '@/lib/session'
import { useFitToBox } from '@/hooks/useFitToBox'

export function safeNext(next: string | null) {
  if (!next?.startsWith('/') || next.startsWith('//') || next.includes('\\') || /\p{Cc}/u.test(next)) return null
  const origin = window.location.origin
  const url = new URL(next, origin)
  return url.origin === origin && !url.pathname.startsWith('//') ? next : null
}

const legend = [
  ['SPA Signed', 'bg-v2-signed-bg'],
  ['With Bank', 'bg-v2-info-fg dark:bg-v2-data-lavender'],
  ['Watch', 'bg-v2-warning-fg'],
  ['At Risk', 'bg-v2-danger-fg'],
  ['Booked', 'border border-v2-strong bg-v2-surface']
]

export function SignInPage() {
  const { profile, setProfile } = usePersona()
  const [chosen, setChosen] = useState(profile.id)
  const [preview, setPreview] = useState<string | null>(null)
  const navigate = useNavigate()
  const selected = profileFor(chosen) ?? profile
  const active = preview ? (profileFor(preview) ?? selected) : selected

  const [params] = useSearchParams()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const { box: formBoxRef, content: formRef } = useFitToBox<HTMLElement, HTMLFormElement>()
  const { box: paneBoxRef, content: paneRef } = useFitToBox<HTMLElement, HTMLDivElement>()
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = safeNext(params.get('next'))
    setProfile(selected)
    if (next) {
      setPending(true)
      setFailed(false)
      try {
        await ensureSession()
        navigate(next, { replace: true })
      } catch {
        setPending(false)
        setFailed(true)
      }
      return
    }
    navigate(PERSONAS.find((p) => p.id === selected.persona)?.home ?? '/')
  }

  // One screen, never scrolled: a window too small for the chooser shrinks it to fit.
  return (
    <main className="fixed inset-0 grid grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-clip bg-v2-canvas font-v2-sans text-v2-text min-[900px]:grid-cols-[minmax(440px,5fr)_7fr]">
      <section
        ref={formBoxRef}
        className="mx-auto flex min-h-0 w-full max-w-[520px] items-center overflow-clip px-6 pt-12 pb-16 min-[900px]:max-w-none min-[900px]:p-16 [@media(max-height:720px)]:py-3"
      >
        <form
          ref={formRef}
          onSubmit={signIn}
          className="mx-auto grid w-full gap-4 min-[900px]:max-w-[440px] [@media(max-height:720px)]:gap-2 motion-safe:*:transition-transform motion-safe:*:duration-200 motion-safe:*:starting:translate-y-2 motion-safe:[&>:nth-child(2)]:delay-[40ms] motion-safe:[&>:nth-child(3)]:delay-[80ms] motion-safe:[&>:nth-child(4)]:delay-[120ms] motion-safe:[&>:nth-child(5)]:delay-[160ms] motion-safe:[&>:nth-child(6)]:delay-[200ms]"
        >
          <Link
            to="/"
            aria-label="Mortar home"
            className="flex w-fit items-center gap-2 text-sm font-medium text-v2-text-secondary hover:text-v2-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-v2-focus"
          >
            <MortarMark size={20} />
            Mortar
          </Link>
          <h1 id="desk-title" className="text-[34px] leading-10 tracking-[-0.04em]">
            Choose A Desk
          </h1>
          <p className="v2-lead text-v2-text-secondary">Demo profiles with sample data. No password needed.</p>
          <ProfileChooser value={chosen} onChange={setChosen} onPreview={setPreview} />
          <p id="desk-scope" className="text-sm text-v2-text-secondary">
            {selected.persona === 'manager' ? 'Access to all cases.' : 'Access to your assigned cases only.'}
          </p>
          {failed && <p role="alert">Could not sign in. Try again.</p>}
          <Button disabled={pending} type="submit" size="lg" variant="primary" className="w-full">
            Continue As {selected.name}
          </Button>
        </form>
      </section>
      <aside
        ref={paneBoxRef}
        aria-hidden="true"
        className="m-4 hidden min-h-0 flex-col items-center justify-center overflow-clip rounded-v2-xl bg-v2-shell shadow-v2-shell min-[900px]:flex"
      >
        <div ref={paneRef} className="flex w-full shrink-0 flex-col items-center gap-8 pt-12 pb-4">
          <TowerPane lit={(cell) => lightsCell(active, cell)} />
          <ul className="flex flex-wrap justify-center gap-4 text-xs font-medium">
            {legend.map(([label, color]) => (
              <li key={label} className="flex items-center gap-1">
                <span className={`size-3 rounded-v2-xs ${color}`} />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </main>
  )
}
