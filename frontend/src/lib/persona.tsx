/**
 * Persona provider + hook for the staff role the app is being used as.
 *
 * Mortar is shared by Sales Admin, Loan Admin, Legal Admin and Manager; the active
 * persona decides which route `/` redirects to, which sidebar item leads, and
 * which pages the role can open at all. The choice persists in localStorage
 * under `mortar.profile` so a workstation reopens with the same named profile.
 */

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { profileForPersona, type StaffProfile, type OwnerRole, type Persona } from '@mortar/core'
import { readProfile, selectProfile } from './session'

export type { Persona }

/** Static metadata for each persona: dropdown label and home route. */
export type PersonaMeta = {
  id: Persona
  label: string
  home: string
}

/** Every persona the app supports, in dropdown display order. Overview is everyone's home. */
export const PERSONAS: PersonaMeta[] = [
  { id: 'sales-admin', label: 'Sales Admin', home: '/chase' },
  { id: 'loan-admin', label: 'Loan Admin', home: '/chase' },
  { id: 'legal-admin', label: 'Legal Admin', home: '/chase' },
  { id: 'manager', label: 'Manager', home: '/chase' }
]

/** Persona used before the user expresses a preference. */
export const DEFAULT_PERSONA: Persona = 'sales-admin'

/**
 * Where a persona reaches a page: the sidebar (`primary`), the Add menu
 * (`add`), or the More list in the profile menu (`account`).
 */
export type NavGroup = 'primary' | 'add' | 'account'

/** Which labelled group of sidebar links a page sits in. */
export type SidebarGroupId = 'work' | 'bringIn' | 'plan'

/**
 * The persona-scoped pages.
 *
 * One map drives the sidebar, the Add menu, the profile menu and the route
 * guard, so a role can never be shown a page it cannot open. `personas` says
 * who may open the page. `sidebar` gives its slot in each persona's sidebar;
 * a persona that may open the page but has no slot reaches it from `group`.
 */
export type PersonaPage = {
  to: string
  label: string
  /** Where the page sits for a persona with no sidebar slot. */
  group: Exclude<NavGroup, 'primary'>
  /** The sidebar group that shows the page; a page with none is reached from the profile menu. */
  navGroup?: SidebarGroupId
  /** The personas that may open this page. */
  personas: readonly Persona[]
  /** The page's position in each persona's sidebar, from 0. */
  sidebar?: Partial<Record<Persona, number>>
}

const EVERYONE: readonly Persona[] = ['sales-admin', 'loan-admin', 'legal-admin', 'manager']

export const PERSONA_PAGES: readonly PersonaPage[] = [
  {
    to: '/chase',
    label: 'Overview',
    group: 'account',
    navGroup: 'work',
    personas: EVERYONE,
    sidebar: { 'sales-admin': 0, 'loan-admin': 0, 'legal-admin': 0, manager: 0 }
  },
  {
    to: '/needs',
    label: 'Mortar Needs',
    group: 'account',
    navGroup: 'work',
    personas: EVERYONE,
    sidebar: { 'sales-admin': 1, 'loan-admin': 1, 'legal-admin': 1, manager: 1 }
  },
  { to: '/team', label: 'Team', group: 'account', navGroup: 'plan', personas: ['manager'], sidebar: { manager: 1 } },
  {
    to: '/forecast',
    label: 'Forecast',
    group: 'account',
    navGroup: 'plan',
    personas: EVERYONE,
    sidebar: { manager: 2 }
  },
  { to: '/what-works', label: 'What Works', group: 'account', navGroup: 'plan', personas: EVERYONE },
  {
    to: '/legal',
    label: 'Legal',
    group: 'account',
    navGroup: 'work',
    personas: ['legal-admin', 'manager'],
    sidebar: { 'legal-admin': 2, manager: 5 }
  },
  {
    to: '/sales-chart',
    label: 'Sales Chart',
    group: 'account',
    navGroup: 'work',
    personas: EVERYONE,
    sidebar: { 'sales-admin': 3, 'loan-admin': 3, manager: 3 }
  },
  {
    to: '/bookings',
    label: 'Bookings',
    group: 'account',
    navGroup: 'work',
    personas: EVERYONE,
    sidebar: { 'sales-admin': 2, 'loan-admin': 2, 'legal-admin': 3, manager: 4 }
  },
  { to: '/documents/upload', label: 'Upload Document', group: 'add', navGroup: 'bringIn', personas: EVERYONE },
  { to: '/import', label: 'Add Bookings', group: 'add', navGroup: 'bringIn', personas: ['sales-admin', 'manager'] },
  { to: '/settings', label: 'Settings', group: 'account', personas: EVERYONE }
] as const

/** Where `persona` reaches `page`. */
export function navGroupFor(page: PersonaPage, persona: Persona): NavGroup {
  return page.sidebar?.[persona] !== undefined ? 'primary' : page.group
}

/** The pages a persona can open in `group`; sidebar pages come in that persona's slot order. */
export function pagesForPersona(persona: Persona, group: NavGroup = 'primary'): PersonaPage[] {
  const pages = PERSONA_PAGES.filter((page) => page.personas.includes(persona) && navGroupFor(page, persona) === group)
  return group === 'primary' ? pages.sort((a, b) => a.sidebar![persona]! - b.sidebar![persona]!) : pages
}

/** The sidebar's groups for a persona, in order, each with its pages in that persona's slot order. Empty groups are left out. */
export function sidebarGroupsFor(persona: Persona): { id: SidebarGroupId; pages: PersonaPage[] }[] {
  const slot = (page: PersonaPage) => page.sidebar?.[persona] ?? Number.MAX_SAFE_INTEGER
  return (['work', 'bringIn', 'plan'] as const)
    .map((id) => ({
      id,
      pages: PERSONA_PAGES.filter((page) => page.navGroup === id && page.personas.includes(persona)).sort(
        (a, b) => slot(a) - slot(b)
      )
    }))
    .filter((group) => group.pages.length > 0)
}

/** A page's Hero Card numeral: its place in the persona's sidebar, from `01`, or `00` for a page the sidebar does not show. */
export function pageNumeral(persona: Persona, path: string): string {
  const order = sidebarGroupsFor(persona).flatMap((group) => group.pages.map((page) => page.to))
  const at = order.indexOf(path)
  return String(at + 1).padStart(2, '0')
}

/** The pages in the profile menu's More list: the ones a persona can open that the sidebar does not show. */
export function profileMenuPagesFor(persona: Persona): PersonaPage[] {
  return PERSONA_PAGES.filter((page) => page.personas.includes(persona) && !page.navGroup)
}

/** The page at `path`, or `undefined` when the route is not persona-scoped. */
export function pageAt(path: string): PersonaPage | undefined {
  return PERSONA_PAGES.find((page) => path === page.to || path.startsWith(`${page.to}/`))
}

/** Whether the persona can open the page at `path`. */
export function canPersonaOpen(persona: Persona, path: string): boolean {
  const page = pageAt(path)
  return page ? page.personas.includes(persona) : true
}

/** The label of a persona page, for the guard's toast. */
export function pageLabelFor(path: string): string {
  return pageAt(path)?.label ?? 'That Page'
}

/**
 * The owner role each persona's work sits under, typed as `OwnerRole`.
 *
 * `PERSONA_STAFF` in `@mortar/core` carries the same pairing as a plain string;
 * this reads it rather than restating the names, so the two cannot drift.
 */
export const PERSONA_DESK_ROLE: Record<Persona, OwnerRole> = {
  'sales-admin': 'sales_admin',
  'loan-admin': 'loan_admin',
  'legal-admin': 'legal',
  manager: 'sales_admin'
}

/** localStorage key holding the persisted persona choice. */
export const PERSONA_STORAGE_KEY = 'mortar.persona'

/**
 * Value exposed by `usePersona`. `persona` is the active id, `meta` its label
 * and home route, and `home` is the route `/` should redirect to.
 */
type PersonaContextValue = {
  profile: StaffProfile
  setProfile: (profile: StaffProfile) => void
  persona: Persona
  meta: PersonaMeta
  home: string
  setPersona: (persona: Persona) => void
}

const PersonaContext = createContext<PersonaContextValue | undefined>(undefined)

/**
 * Wraps the React tree with persona context. Mount once near the root,
 * inside `BrowserRouter` so consumers can navigate on change.
 */
export function PersonaProvider({ children, initialPersona }: { children: ReactNode; initialPersona?: Persona }) {
  const [profile, setProfileState] = useState<StaffProfile>(() =>
    initialPersona ? profileForPersona(initialPersona) : readProfile()
  )
  const persona = profile.persona
  const meta = PERSONAS.find((p) => p.id === persona) ?? PERSONAS[0]

  const setProfile = useCallback((next: StaffProfile) => {
    selectProfile(next)
    setProfileState(next)
    try {
      window.localStorage.setItem(PERSONA_STORAGE_KEY, next.persona)
    } catch {
      /* Storage is optional. */
    }
  }, [])

  const setPersona = useCallback(
    (next: Persona) => {
      setProfile(profileForPersona(next))
      try {
        window.localStorage.setItem(PERSONA_STORAGE_KEY, next)
      } catch {
        // localStorage unavailable: the in-memory switch still applies
      }
    },
    [setProfile]
  )

  return (
    <PersonaContext.Provider value={{ persona, profile, setProfile, meta, home: meta.home, setPersona }}>
      {children}
    </PersonaContext.Provider>
  )
}

const stay = () => {}

/** Shows the app as `profile` without signing in as them: no session, nothing saved. For the Guided Tour only. */
export function PracticePersona({ profile, children }: { profile: StaffProfile; children: ReactNode }) {
  const meta = PERSONAS.find((p) => p.id === profile.persona) ?? PERSONAS[0]
  return (
    <PersonaContext.Provider
      value={{ persona: profile.persona, profile, setProfile: stay, meta, home: meta.home, setPersona: stay }}
    >
      {children}
    </PersonaContext.Provider>
  )
}

/**
 * Hook that returns the active persona context. Must be called inside
 * `PersonaProvider`; throws otherwise.
 */
export function usePersona() {
  const context = useContext(PersonaContext)
  if (!context) {
    throw new Error('usePersona must be used within a PersonaProvider')
  }
  return context
}

/** The Hero Card numeral for the page at `path`, in the active persona's sidebar order. */
export function usePageNumeral(path: string): string {
  return pageNumeral(usePersonaSafe().persona, path)
}

/** Safe hook that returns active persona context or fallback when outside PersonaProvider. */
export function usePersonaSafe(): PersonaContextValue {
  const context = useContext(PersonaContext)
  if (!context) {
    const defaultMeta = PERSONAS[1] // Loan Admin as default fallback
    return {
      persona: 'loan-admin',
      profile: profileForPersona('loan-admin'),
      setProfile: () => {},
      meta: defaultMeta,
      home: defaultMeta.home,
      setPersona: () => {}
    }
  }
  return context
}
