import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import {
  PERSONA_PAGES,
  PERSONA_STORAGE_KEY,
  PersonaProvider,
  canPersonaOpen,
  navGroupFor,
  pageAt,
  pagesForPersona,
  profileMenuPagesFor,
  sidebarGroupsFor,
  usePersona,
  type Persona
} from '@/lib/persona'

const wrapper = ({ children }: { children: ReactNode }) => <PersonaProvider>{children}</PersonaProvider>

describe('persona context', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('defaults to Sales Admin with the chase list as home', () => {
    const { result } = renderHook(() => usePersona(), { wrapper })
    expect(result.current.persona).toBe('sales-admin')
    expect(result.current.home).toBe('/chase')
  })

  it('persists a persona switch to localStorage', () => {
    const { result } = renderHook(() => usePersona(), { wrapper })
    act(() => result.current.setPersona('legal-admin'))
    expect(result.current.persona).toBe('legal-admin')
    expect(result.current.home).toBe('/chase')
    expect(window.localStorage.getItem(PERSONA_STORAGE_KEY)).toBe('legal-admin')
  })

  it('restores a previously stored persona', () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'loan-admin')
    const { result } = renderHook(() => usePersona(), { wrapper })
    expect(result.current.persona).toBe('loan-admin')
    expect(result.current.home).toBe('/chase')
  })

  it('migrates the retired finance id to legal-admin', () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'finance')
    const { result } = renderHook(() => usePersona(), { wrapper })
    expect(result.current.persona).toBe('legal-admin')
    expect(result.current.home).toBe('/chase')
  })

  it('falls back to the default when storage holds an unknown value', () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'not-a-persona')
    const { result } = renderHook(() => usePersona(), { wrapper })
    expect(result.current.persona).toBe('sales-admin')
  })
})

describe('persona pages', () => {
  it('gives each persona a short sidebar with Overview first', () => {
    expect(pagesForPersona('sales-admin').map((p) => p.label)).toEqual([
      'Overview',
      'Mortar Needs',
      'Bookings',
      'Sales Chart'
    ])
    expect(pagesForPersona('loan-admin').map((p) => p.label)).toEqual([
      'Overview',
      'Mortar Needs',
      'Bookings',
      'Sales Chart'
    ])
    expect(pagesForPersona('legal-admin').map((p) => p.label)).toEqual([
      'Overview',
      'Mortar Needs',
      'Legal',
      'Bookings'
    ])
    expect(pagesForPersona('manager').map((p) => p.label)).toEqual([
      'Overview',
      'Mortar Needs',
      'Team',
      'Forecast',
      'Sales Chart',
      'Bookings',
      'Legal'
    ])
  })

  it('makes Overview every persona’s home', () => {
    expect(pagesForPersona('legal-admin')[0].to).toBe('/chase')
    expect(pagesForPersona('loan-admin')[0].to).toBe('/chase')
  })

  it('moves the pages that left the sidebar to the account menu and the Add menu', () => {
    expect(pagesForPersona('sales-admin', 'account').map((p) => p.to)).toEqual([
      '/forecast',
      '/what-works',
      '/settings'
    ])
    expect(pagesForPersona('legal-admin', 'account').map((p) => p.to)).toEqual([
      '/forecast',
      '/what-works',
      '/sales-chart',
      '/settings'
    ])
    expect(pagesForPersona('manager', 'account').map((p) => p.to)).toEqual(['/what-works', '/settings'])
    expect(pagesForPersona('sales-admin', 'add').map((p) => p.to)).toEqual(['/documents/upload', '/import'])
    expect(pagesForPersona('loan-admin', 'add').map((p) => p.to)).toEqual(['/documents/upload'])
    expect(
      navGroupFor(
        PERSONA_PAGES.find((p) => p.to === '/forecast')!,
        'manager'
      )
    ).toBe('primary')
  })

  it('lets each persona open exactly its own pages', () => {
    const open = (persona: Persona) => PERSONA_PAGES.filter((p) => p.personas.includes(persona)).map((p) => p.to)
    expect(open('sales-admin').sort()).toEqual(
      [
        '/bookings',
        '/chase',
        '/documents/upload',
        '/forecast',
        '/import',
        '/needs',
        '/sales-chart',
        '/settings',
        '/what-works'
      ].sort()
    )
    expect(open('loan-admin').sort()).toEqual(
      [
        '/bookings',
        '/chase',
        '/documents/upload',
        '/forecast',
        '/needs',
        '/sales-chart',
        '/settings',
        '/what-works'
      ].sort()
    )
    expect(open('legal-admin').sort()).toEqual(
      [
        '/bookings',
        '/chase',
        '/documents/upload',
        '/forecast',
        '/legal',
        '/needs',
        '/sales-chart',
        '/settings',
        '/what-works'
      ].sort()
    )
    expect(open('manager')).toHaveLength(11)
  })

  it('answers the guard from the same map the sidebar reads', () => {
    expect(canPersonaOpen('sales-admin', '/chase')).toBe(true)
    expect(canPersonaOpen('sales-admin', '/legal')).toBe(false)
    expect(canPersonaOpen('loan-admin', '/import')).toBe(false)
    // Anything not on the map (the case page, `/app`, a public route) is open.
    expect(canPersonaOpen('sales-admin', '/bookings/BK-9001')).toBe(true)
    expect(canPersonaOpen('sales-admin', '/app')).toBe(true)
  })

  it('matches a case path back to the page it hangs off, for the breadcrumb', () => {
    expect(pageAt('/bookings/BK-9001')?.to).toBe('/bookings')
    expect(pageAt('/bookings')).toBeDefined()
    expect(pageAt('/nope')).toBeUndefined()
  })
})

describe('sidebar groups and the profile menu', () => {
  it('groups each role under Work, Bring In and Plan, and leaves Settings to the profile menu', () => {
    expect(sidebarGroupsFor('sales-admin').map((g) => [g.id, g.pages.map((p) => p.to)])).toEqual([
      ['work', ['/chase', '/needs', '/bookings', '/sales-chart']],
      ['bringIn', ['/documents/upload', '/import']],
      ['plan', ['/forecast', '/what-works']]
    ])
    expect(sidebarGroupsFor('legal-admin')[0]!.pages.map((p) => p.to)).toEqual([
      '/chase',
      '/needs',
      '/legal',
      '/bookings',
      '/sales-chart'
    ])
    expect(sidebarGroupsFor('loan-admin').map((g) => g.id)).toEqual(['work', 'bringIn', 'plan'])
    expect(profileMenuPagesFor('sales-admin').map((p) => p.to)).toEqual(['/settings'])
    expect(profileMenuPagesFor('manager').map((p) => p.to)).toEqual(['/settings'])
  })
})
