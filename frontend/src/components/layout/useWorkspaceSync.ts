import { useEffect, useLayoutEffect } from 'react'
import { useChatStore } from '@/components/brain/chatStore'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { notificationStore } from '@/lib/notificationStore'

/**
 * What every signed-in shell keeps going: the Manager's flags as notifications, fresh records, and
 * no Mortar AI thread for a booking the person may no longer open.
 */
export function useWorkspaceSync() {
  const { snapshot, refreshQuietly } = useSnapshot()
  const { profile, persona } = usePersona()
  const chats = useChatStore()
  // A lost booking's thread closes, and its request stops, whichever view is open.
  useLayoutEffect(() => {
    if (!snapshot || !chats) return
    const open = new Set(snapshot.bookings.map((b) => b.id))
    for (const thread of chats.threads) if (!open.has(thread.bookingId!)) chats.deleteThread(thread.id)
    for (const id of chats.lost) if (!open.has(id)) chats.settleLost(id)
  }, [snapshot, chats])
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
