/**
 * Main authenticated application shell (docs/DESIGN.md, Window And Shells).
 * On a plain canvas sit two porcelain shells: the sidebar and the content
 * shell. The window never scrolls; only the inside of the content shell does.
 * Below `lg` the sidebar becomes a drawer opened from a slim top bar.
 * The dashboard and Mortar AI share it, so what is around the page stays when the
 * view changes; Mortar AI draws its own content shell, which does not scroll.
 * The app pages carry no site footer; that belongs to the public pages only.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useChatStore } from '@/components/brain/chatStore'
import { usePersona } from '@/lib/persona'
import { AppNav } from './AppNav'
import { AppSidebar, useIsDesktop } from './AppSidebar'
import { TourButton } from '@/tour/TourButton'
import { useWorkspaceSync } from './useWorkspaceSync'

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
  useWorkspaceSync()
  const desktop = useIsDesktop()
  // The dashboard page to come back to after a visit to Mortar AI.
  const { pathname, search } = useLocation()
  const ai = pathname === '/ai'
  // Another person starts with no page remembered, and is on this one.
  const { profile } = usePersona()
  const remember = useChatStore()?.rememberDashboard
  useEffect(() => {
    if (!ai) remember?.(pathname + search)
  }, [remember, ai, pathname, search, profile.id])
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  return (
    <div
      data-app-shell=""
      className="flex h-dvh flex-col overflow-hidden bg-v2-canvas font-v2-sans lg:flex-row lg:gap-4 lg:p-4"
    >
      <AppSidebar mobileOpen={mobileSidebarOpen} onMobileClose={() => setMobileSidebarOpen(false)} />
      {!desktop && <AppNav minimal={minimalNav} onMenuClick={() => setMobileSidebarOpen(true)} />}
      {ai ? (
        children
      ) : (
        <main
          data-content-shell
          className="relative min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-v2-shell [scrollbar-gutter:stable] lg:rounded-v2-xl lg:shadow-v2-shell"
        >
          {children}
        </main>
      )}
      <TourButton />
    </div>
  )
}
