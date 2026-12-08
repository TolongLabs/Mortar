import { useEffect, useState } from 'react'
import { fetchRenovationPackages, type RenovationPackage } from './api'

/** The renovation packages, read once per page load and re-read after a save. A failed read reads as none. */
export function useRenovationPackages(): {
  packages: RenovationPackage[]
  set: (packages: RenovationPackage[]) => void
} {
  const [packages, setPackages] = useState<RenovationPackage[]>([])
  useEffect(() => {
    let live = true
    fetchRenovationPackages()
      .then((p) => live && setPackages(p))
      .catch(() => live && setPackages([]))
    return () => {
      live = false
    }
  }, [])
  return { packages, set: setPackages }
}
