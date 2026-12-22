import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { CARD } from '@/components/v2/Card'
import { ApiError, fetchConsent, decideConsent, type ConsentRequest } from '@/lib/api'
import { PERSONAS } from '@/lib/persona'

export function ConnectPage() {
  const [params] = useSearchParams()
  const id = params.get('request') ?? ''
  return (
    <main className="flex min-h-dvh items-center justify-center bg-v2-canvas p-4 font-v2-sans text-v2-text">
      <section className={`${CARD} min-w-0 w-full max-w-md space-y-4 p-6 wrap-anywhere`}>
        <h1 className="text-2xl">Connect An AI App</h1>
        <Consent key={id} id={id} />
      </section>
    </main>
  )
}

function Consent({ id }: { id: string }) {
  const navigate = useNavigate()
  const [state, show] = useState<ConsentRequest | 'loading' | 'missing' | 'error'>(id ? 'loading' : 'missing')
  const [pending, wait] = useState(false)
  const handleError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && (error.status === 401 || error.status === 409)) {
        const next = '/connect?request=' + encodeURIComponent(id)
        navigate('/sign-in?next=' + encodeURIComponent(next), { replace: true })
      } else show(error instanceof ApiError && error.status === 404 ? 'missing' : 'error')
    },
    [id, navigate]
  )
  useEffect(() => {
    if (!id) return
    let current = true
    fetchConsent(id).then(
      (data) => {
        if (current) show(data)
      },
      (error) => {
        if (current) handleError(error)
      }
    )
    return () => {
      current = false
    }
  }, [id, handleError])

  async function decide(decision: 'allow' | 'deny') {
    wait(true)
    try {
      const { redirectTo } = await decideConsent(id, decision)
      window.location.assign(redirectTo)
    } catch (error) {
      handleError(error)
    }
  }
  if (state === 'loading') return <p role="status">Loading request...</p>
  if (state === 'missing') return <p role="alert">This request is missing or expired. Start again in your AI app.</p>
  if (state === 'error') return <p role="alert">Could not complete the request. Try again in your AI app.</p>
  const { clientName, profile, redirectHost } = state
  return (
    <>
      <p>
        <strong className="font-medium">
          <bdi>{clientName}</bdi>
        </strong>{' '}
        (unverified) wants to read Mortar as{' '}
        <strong className="font-medium">
          {profile.name} ({PERSONAS.find((p) => p.id === profile.persona)?.label})
        </strong>
        .
      </p>
      <p>It can find bookings, open cases, read queues, forecasts and playbooks. It cannot change anything.</p>
      <p>
        Return to <bdi>{redirectHost}</bdi>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => decide('allow')}>
          Allow
        </Button>
        <Button variant="secondary" disabled={pending} onClick={() => decide('deny')}>
          Deny
        </Button>
      </div>
    </>
  )
}
