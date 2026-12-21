import { useEffect, useState } from 'react'

/** Whether the time `expiresAt` has passed, updating when it does. */
export function useExpired(expiresAt: string | undefined): boolean {
  const [passed, setPassed] = useState<string | null>(null)
  useEffect(() => {
    if (!expiresAt) return
    const timer = setTimeout(() => setPassed(expiresAt), Math.max(0, Date.parse(expiresAt) - Date.now()))
    return () => clearTimeout(timer)
  }, [expiresAt])
  return !!expiresAt && passed === expiresAt
}
