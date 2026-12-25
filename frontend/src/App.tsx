/**
 * Declares the top-level React Router shell for Mortar.
 * `/` is the landing page, which brings its own bar and footer, and `/app`
 * redirects to the active persona's home route. Only `/faq` sits inside
 * SiteShell, which adds the fixed bar and the footer; the app routes, the 404
 * and `/sign-in` render without them.
 *
 * The case page is open to every persona. The rest of the desks sit behind
 * `PersonaRoute`, which checks the URL against the same page map the sidebar
 * reads.
 */
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { PersonaRoute } from './components/layout/PersonaRoute'
import { SiteShell } from './components/layout/SiteShell'
import { usePersona } from './lib/persona'
import { BookingsPage } from './pages/BookingsPage'
import { BookingDetailPage } from './pages/BookingDetailPage'
import { MortarAiPage } from './pages/MortarAiPage'
import { UploadDocumentPage } from './pages/UploadDocumentPage'
import { ChasePage } from './pages/ChasePage'
import { FaqPage } from './pages/FaqPage'
import { ForecastPage } from './pages/ForecastPage'
import { ImportPage } from './pages/ImportPage'
import { LandingPage } from './pages/LandingPage'
import { LegalPage } from './pages/LegalPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { SettingsPage } from './pages/SettingsPage'
import { ConnectPage } from './pages/ConnectPage'
import { SignInPage } from './pages/SignInPage'
import { TeamPage } from './pages/TeamPage'
import { WhatWorksPage } from './pages/WhatWorksPage'
import { SalesChartPage } from '@/pages/SalesChartPage'

/** Sends `/app` to the current persona's home route. */
function HomeRedirect() {
  const { home } = usePersona()
  return <Navigate to={home} replace />
}

/** The old Simple View address: one page shows every booking now. The query stays, for Today's Check And Send. */
function BookingFlowRedirect() {
  const { id = '' } = useParams()
  const { search } = useLocation()
  return <Navigate to={{ pathname: `/bookings/${encodeURIComponent(id)}`, search }} replace />
}

/**
 * Sets up the app router. The router is mounted under AppErrorBoundary in
 * frontend/src/main.tsx so route crashes show the recovery UI.
 */
export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<SiteShell />}>
        <Route path="/faq" element={<FaqPage />} />
      </Route>
      <Route path="/app" element={<HomeRedirect />} />
      <Route element={<AppShell />}>
        {/* Every persona may open Mortar AI. */}
        <Route path="/ai" element={<MortarAiPage />} />
        {/* Open to every role: a case can be handed to any of them. */}
        <Route path="/bookings/:id" element={<BookingDetailPage />} />
        <Route path="/bookings/:id/flow" element={<BookingFlowRedirect />} />
        {/* Persona-scoped: the sidebar and the guard read one map. */}
        <Route
          path="*"
          element={
            <PersonaRoute>
              <Routes>
                <Route path="/team" element={<TeamPage />} />
                <Route path="/sales-chart" element={<SalesChartPage />} />
                {/* The old Manager page became Team; keep its links working. */}
                <Route path="/manager" element={<Navigate to="/team" replace />} />
                <Route path="/bookings" element={<BookingsPage />} />
                <Route path="/documents/upload" element={<UploadDocumentPage />} />
                <Route path="/chase" element={<ChasePage />} />
                <Route path="/legal" element={<LegalPage />} />
                <Route path="/forecast" element={<ForecastPage />} />
                <Route path="/what-works" element={<WhatWorksPage />} />
                <Route path="/import" element={<ImportPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Routes>
            </PersonaRoute>
          }
        />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
      <Route path="/connect" element={<ConnectPage />} />
      <Route path="/sign-in" element={<SignInPage />} />
    </Routes>
  )
}
