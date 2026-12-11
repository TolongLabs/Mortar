/**
 * Main authenticated application shell (docs/DESIGN.md, Window And Shells).
 * On a plain canvas sit two porcelain shells: the sidebar and the content
 * shell. The window never scrolls; only the inside of the content shell does.
 * Below `lg` the sidebar becomes a drawer opened from a slim top bar.
 * The app pages carry no site footer; that belongs to the public pages only.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { notificationStore } from '@/lib/notificationStore'
import { AppNav } from './AppNav'
import { AppSidebar, useIsDesktop } from './AppSidebar'
import { TourProvider } from '@/tour/TourProvider'
import { TourButton } from '@/tour/TourButton'

type AppLayoutProps = {
  children: ReactNode
  /** Pass minimal to AppNav for full-screen pages */
  minimalNav?: boolean
}

/**
 * Renders the shared app frame around route content.
 * Expects children for the active page and an optional minimal nav mode for focused screens.
 */
export function AppLayout({ children, minimalNav }: AppLayoutProps) {
  const { snapshot, refreshQuietly } = useSnapshot()
  const { profile, persona } = usePersona()
  const desktop = useIsDesktop()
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
    }, 30000)
    return () => clearInterval(timer)
  }, [refreshQuietly])
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  return (
    <div
      data-app-shell=""
      className="flex h-dvh flex-col overflow-hidden bg-v2-canvas font-v2-sans lg:flex-row lg:gap-4 lg:p-4"
    >
      <AppSidebar mobileOpen={mobileSidebarOpen} onMobileClose={() => setMobileSidebarOpen(false)} />
      {!desktop && <AppNav minimal={minimalNav} onMenuClick={() => setMobileSidebarOpen(true)} />}
      <TourProvider>
        <main
          data-content-shell
          className="relative min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-v2-shell [scrollbar-gutter:stable] lg:rounded-v2-xl lg:shadow-v2-shell"
        >
          {children}
        </main>
        <TourButton />
      </TourProvider>
    </div>
  )
}
