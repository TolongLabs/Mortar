import { useEffect } from 'react'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { notificationStore } from '@/lib/notificationStore'

/** What every signed-in shell keeps going: the Manager's flags as notifications, and fresh records. */
export function useWorkspaceSync() {
  const { snapshot, refreshQuietly } = useSnapshot()
  const { profile, persona } = usePersona()
  useEffect(() => {
    for (const task of snapshot?.tasks ?? []) {
      const relevant =
        persona === 'sales-admin'
          ? task.ownerName === profile?.name && (task.ownerRole === 'sales_admin' || task.ownerRole === 'sales')
          : persona === 'loan-admin'
            ? task.ownerRole === 'loan_admin' && task.ownerName === profile.name
            : persona === 'legal-admin'
              ? task.ownerRole === 'legal' && task.ownerName === profile.name
              : false
      if (relevant && task.status === 'open' && task.managerFlaggedBy) notificationStore.managerTask(task)
    }
  }, [snapshot, persona, profile?.name])
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refreshQuietly()
    }, 5000)
    return () => clearInterval(timer)
  }, [refreshQuietly])
}
