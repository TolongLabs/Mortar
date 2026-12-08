import { useEffect, useState } from 'react'
import { fetchRenovationPackages, type RenovationPackage } from './api'

/**
 * The renovation packages, read once per page load and re-read after a save. While the read is running
 * or after it failed, `packages` is empty and `loading` / `error` say why, so an editor never saves a
 * partial list over the real one.
 */
export function useRenovationPackages(): {
  packages: RenovationPackage[]
  loading: boolean
  error: string | null
  set: (packages: RenovationPackage[]) => void
} {
  const [packages, setPackages] = useState<RenovationPackage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    fetchRenovationPackages()
      .then((p) => {
        if (!live) return
        setPackages(p)
        setError(null)
        setLoading(false)
      })
      .catch((cause) => {
        if (!live) return
        setError(cause instanceof Error ? cause.message : 'Renovation Packages Could Not Be Loaded.')
        setLoading(false)
      })
    return () => {
      live = false
    }
  }, [])
  return {
    packages,
    loading,
    error,
    set: (next) => {
      setPackages(next)
      setError(null)
    }
  }
}
