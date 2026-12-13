/**
 * Import route: bringing existing bookings into Mortar from a spreadsheet.
 * The sheet is read in the browser (`readSheetFile`, then `readBookingSheet`
 * from `@mortar/core`), every row is shown with what is wrong with it, and
 * only the ready rows are sent, as one batch, to `POST /api/bookings/import`.
 * Units an open booking already holds are caught here and again on the server.
 * The confirmation (`ImportedCard`) can undo the batch.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Download } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  DEMO_PROFILES,
  PERSONA_STAFF,
  REQUIRED_FIELDS,
  SHEET_FIELD_LABELS,
  readBookingSheet,
  unitKey,
  type Booking,
  type SheetCell,
  type SheetDefaults,
  type SheetField
} from '@mortar/core'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { ApiError, fetchInventory, importBookings } from '@/lib/api'
import { useProjectSettings } from '@/lib/projectSettings'
import { cn } from '@/lib/utils'
import { DirectTableImport } from '@/components/import/DirectTableImport'
import { DropZone } from '@/components/import/DropZone'
import { ImportedCard } from '@/components/import/ImportedCard'
import { SheetReview } from '@/components/import/SheetReview'
import { SheetReadError, readSheetFile } from '@/components/import/readSheetFile'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { notify } from '@/components/ui/toastConfig'
import { CARD, StatusPill, WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'

/** The profiles a Manager may assign a booking to, the same ones the server accepts. */
const SALES_PROFILES = DEMO_PROFILES.filter((p) => p.persona === 'sales-admin').map((p) => p.name)

/** The project most bookings belong to. */
export function mainProject(bookings: Booking[]): string {
  const counts = new Map<string, number>()
  for (const b of bookings) counts.set(b.project, (counts.get(b.project) ?? 0) + 1)
  let best = 'Unnamed Project'
  let most = 0
  for (const [project, n] of counts) {
    if (n > most) {
      best = project
      most = n
    }
  }
  return best
}

const OPTIONAL_COLUMNS = (Object.keys(SHEET_FIELD_LABELS) as SheetField[])
  .filter((field) => !REQUIRED_FIELDS.includes(field))
  .map((field) => SHEET_FIELD_LABELS[field])

const TAB =
  'h-8 rounded-full! px-4 py-0 text-[13px] text-v2-text-secondary after:hidden hover:text-v2-text focus-visible:ring-2 focus-visible:ring-v2-focus data-[state=active]:bg-v2-surface data-[state=active]:text-v2-text data-[state=active]:shadow-v2-card motion-reduce:transition-none'

const IMPORT_CARD = cn(CARD, 'min-w-0 [&>*]:border-0 [&>*]:bg-transparent [&>*]:shadow-none')

function ImportAlert({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className={cn(CARD, 'flex flex-wrap items-center gap-2 p-3 text-[13px] leading-[18px] text-v2-text-secondary')}
    >
      <StatusPill tone="danger">Could Not Load</StatusPill>
      <p className="min-w-0 flex-1">{message}</p>
      {onRetry && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="motion-reduce:transition-none motion-reduce:active:scale-100"
          onClick={onRetry}
        >
          Try Again
        </Button>
      )}
    </div>
  )
}

export function ImportPage() {
  const { snapshot, error: loadError, refresh } = useSnapshot()
  const { persona, profile } = usePersona()
  // The Add menu's New Booking opens on Demo Entry.
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') === 'type' ? 'type' : 'upload'

  const { settings, loading: settingsLoading, error: settingsError, refreshSettings } = useProjectSettings()
  const [inventory, setInventory] = useState<{ project: string; unit: string }[] | null>(null)
  const [inventoryError, setInventoryError] = useState<string | null>(null)
  const [inventoryAttempt, setInventoryAttempt] = useState(0)
  useEffect(() => {
    let current = true
    void fetchInventory()
      .then((result) => {
        if (current) {
          setInventory(result.held)
          setInventoryError(null)
        }
      })
      .catch(() => {
        if (current) setInventoryError('Could not check available units.')
      })
    return () => {
      current = false
    }
  }, [snapshot, inventoryAttempt])

  const [file, setFile] = useState<File | null>(null)
  const [cells, setCells] = useState<SheetCell[][] | null>(null)
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [imported, setImported] = useState<{ importId: string; bookings: Booking[] } | null>(null)
  /** Bumped to remount the drop zone empty once a sheet has been imported. */
  const [zoneKey, setZoneKey] = useState(0)
  /** Ignores a slow read that finishes after a newer file replaced it. */
  const readToken = useRef(0)

  const onFile = async (next: File | null) => {
    const token = (readToken.current += 1)
    setFile(next)
    setCells(null)
    setReadError(null)
    setImported(null)
    setReading(next !== null)
    if (!next) return
    try {
      const read = await readSheetFile(next)
      if (token === readToken.current) setCells(read)
    } catch (e) {
      if (token === readToken.current) {
        setReadError(e instanceof SheetReadError ? e.message : 'This file could not be read. Try saving it again.')
      }
    } finally {
      if (token === readToken.current) setReading(false)
    }
  }

  const defaults = useMemo<SheetDefaults | null>(
    () =>
      snapshot
        ? {
            project: settings.projectName,
            salesOwner: persona === 'manager' ? PERSONA_STAFF['sales-admin'].name : profile.name,
            loanOwner: PERSONA_STAFF['loan-admin'].name,
            legalFirm: settings.defaultLawFirm
          }
        : null,
    [snapshot, settings.projectName, settings.defaultLawFirm, profile.name, persona]
  )

  // Inventory includes held units across profiles without exposing buyer or booking IDs.
  const held = useMemo(
    () => new Map((inventory ?? []).map((unit) => [unitKey(unit.project, unit.unit), 'another booking'])),
    [inventory]
  )

  const sheet = useMemo(
    () =>
      cells && snapshot && defaults && inventory && !settingsLoading && !settingsError
        ? readBookingSheet(cells, {
            referenceDate: snapshot.meta.referenceDate,
            defaults,
            held,
            settings,
            viewer: { persona, name: profile.name },
            salesProfiles: SALES_PROFILES
          })
        : null,
    [cells, snapshot, defaults, held, inventory, settings, settingsLoading, settingsError, persona, profile.name]
  )

  // Ticks belong to one reading of the sheet; a new reading starts with none.
  const [ticks, setTicks] = useState<{ sheet: unknown; lines: ReadonlySet<number> }>({ sheet: null, lines: new Set() })
  const confirmed = ticks.sheet === sheet ? ticks.lines : new Set<number>()
  const confirm = (line: number, checked: boolean) => {
    const lines = new Set(confirmed)
    if (checked) lines.add(line)
    else lines.delete(line)
    setTicks({ sheet, lines })
  }
  const ready = useMemo(
    () =>
      sheet ? sheet.rows.flatMap((r) => (r.draft && (!r.needsConfirm || confirmed.has(r.line)) ? [r.draft] : [])) : [],
    [sheet, confirmed]
  )
  const toFix = sheet ? sheet.rows.filter((r) => !r.draft).length : 0

  const runImport = async () => {
    if (ready.length === 0) return
    setImporting(true)
    try {
      const result = await importBookings({
        bookings: ready,
        reportedBy: profile?.name ?? PERSONA_STAFF[persona].name,
        source: file?.name
      })
      readToken.current += 1
      setImported(result)
      setFile(null)
      setCells(null)
      setZoneKey((k) => k + 1)
      notify.success(
        `${result.bookings.length.toLocaleString()} ${result.bookings.length === 1 ? 'booking' : 'bookings'} imported.`
      )
      await refresh()
    } catch (e) {
      // The server's own words for a refusal it wants read (4xx); a plain sentence
      // for anything else, never a raw status or technical wording (DESIGN.md).
      notify.error(
        e instanceof ApiError
          ? `Could not import the bookings: ${e.message}`
          : 'Could not import the bookings. Try again.'
      )
    } finally {
      setImporting(false)
    }
  }

  const waitingToCheck = cells && !sheet && !settingsError && !inventoryError && !loadError
  const detail = reading
    ? 'Reading The Sheet…'
    : waitingToCheck
      ? 'Checking The Sheet…'
      : sheet && sheet.missing.length === 0
        ? `${sheet.rows.length.toLocaleString()} ${sheet.rows.length === 1 ? 'Row' : 'Rows'} Read`
        : undefined
  const badge =
    sheet && sheet.rows.length > 0 ? (
      toFix > 0 ? (
        <StatusPill tone="warning">{toFix.toLocaleString()} To Review</StatusPill>
      ) : (
        <StatusPill tone="positive">All Ready</StatusPill>
      )
    ) : null

  return (
    <div className="flex min-w-0 flex-col gap-8 p-2 font-v2-sans text-v2-text">
      <div data-tour="import-header">
        <HeroCard
          image="intake"
          numeral="00"
          title="Add Bookings"
          meta="Bring existing bookings in from a sheet, or type them in."
        />
      </div>

      <Tabs
        value={tab}
        onValueChange={(value) => {
          const next = new URLSearchParams(searchParams)
          if (value === 'type') next.set('tab', 'type')
          else next.delete('tab')
          setSearchParams(next, { replace: true })
        }}
        className="gap-4 px-2 pb-10 lg:px-6"
      >
        {inventoryError && (
          <ImportAlert
            message={inventoryError}
            onRetry={() => {
              setInventoryError(null)
              setInventoryAttempt((attempt) => attempt + 1)
            }}
          />
        )}

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2.08fr)_minmax(0,1fr)] [&>*]:min-w-0">
          <div className="flex min-w-0 flex-col gap-4">
            <TabsList
              aria-label="Add Bookings"
              className="max-w-full rounded-full border border-v2-hairline bg-v2-surface-muted p-0.5"
            >
              <TabsTrigger value="upload" className={TAB}>
                Upload A Sheet
              </TabsTrigger>
              <TabsTrigger value="type" className={TAB}>
                Demo Entry
              </TabsTrigger>
            </TabsList>

            <TabsContent value="upload" forceMount hidden={tab !== 'upload'} className="space-y-3">
              <DropZone key={zoneKey} onFile={(next) => void onFile(next)} detail={detail} badge={badge}>
                <Button asChild variant="ghost" size="sm" className="motion-reduce:transition-none">
                  <a href="/booking-sheet-template.xlsx" download>
                    <Download aria-hidden="true" className="size-4" />
                    Download The Excel Template
                  </a>
                </Button>
                <Button asChild variant="ghost" size="sm" className="motion-reduce:transition-none">
                  <a href="/booking-sheet-template.csv" download>
                    Or The CSV Version
                  </a>
                </Button>
              </DropZone>
              {readError && (
                <p role="alert" className={cn(CARD, 'p-3 text-[13px] text-v2-danger-fg')}>
                  {readError}
                </p>
              )}
              {cells && !snapshot && loadError && (
                <ImportAlert
                  message="The sheet can be checked once the current bookings load."
                  onRetry={() => void refresh()}
                />
              )}
            </TabsContent>

            <TabsContent value="type">
              {inventory === null ? (
                !inventoryError && (
                  <div role="status" className={cn(CARD, 'p-6')}>
                    <span className="sr-only">Checking Available Units…</span>
                    <Skeleton className="h-24 bg-v2-hover motion-reduce:animate-none" />
                  </div>
                )
              ) : (
                <div className={IMPORT_CARD}>
                  <DirectTableImport
                    persona={persona}
                    referenceDate={snapshot?.meta.referenceDate ?? ''}
                    held={held}
                    onImported={(res) => {
                      setImported(res)
                      void refresh()
                    }}
                  />
                </div>
              )}
            </TabsContent>
          </div>

          <WidgetCard title="What The Sheet Needs" className="gap-3 p-5">
            <ul className="grid grid-cols-1 gap-x-2 gap-y-1.5 text-[13px] leading-[18px] sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-[repeat(4,auto)]">
              {REQUIRED_FIELDS.map((field) => (
                <li key={field} className="flex items-start gap-1.5">
                  <Check aria-hidden="true" className="mt-[3px] size-3 shrink-0 text-v2-positive-fg" />
                  {SHEET_FIELD_LABELS[field]}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12px] leading-4 text-v2-text-muted">
              Optional: {OPTIONAL_COLUMNS.slice(0, -1).join(', ')} And {OPTIONAL_COLUMNS[OPTIONAL_COLUMNS.length - 1]}.
            </p>

            <div className="mt-3 border-t border-v2-hairline pt-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-medium leading-[22px]">Booking Settings</h3>
                <Button asChild variant="ghost" size="sm" className="motion-reduce:transition-none">
                  <Link to="/settings">{persona === 'manager' ? 'Edit' : 'View'}</Link>
                </Button>
              </div>
              {settingsError ? (
                <ImportAlert message="Project Settings Could Not Be Loaded." onRetry={() => void refreshSettings()} />
              ) : settingsLoading ? (
                <div role="status" className="mt-2">
                  <span className="sr-only">Loading Booking Settings…</span>
                  <Skeleton className="h-10 bg-v2-hover motion-reduce:animate-none" />
                </div>
              ) : (
                <dl className="mt-2 space-y-2 text-[13px] leading-[18px]">
                  <div className="flex justify-between gap-3">
                    <dt className="text-v2-text-muted">Project</dt>
                    <dd className="min-w-0 break-words text-right">{settings.projectName}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-v2-text-muted">Default Law Firm</dt>
                    <dd className="min-w-0 break-words text-right">{settings.defaultLawFirm}</dd>
                  </div>
                </dl>
              )}
            </div>
          </WidgetCard>
        </div>

        {tab === 'upload' && sheet && (
          <div className={IMPORT_CARD}>
            <SheetReview
              sheet={sheet}
              importing={importing}
              onImport={() => void runImport()}
              confirmed={confirmed}
              onConfirm={confirm}
            />
          </div>
        )}
        {imported && (
          <ImportedCard
            importId={imported.importId}
            bookings={imported.bookings}
            onUndone={async () => {
              setImported(null)
              await refresh()
            }}
          />
        )}
      </Tabs>
    </div>
  )
}
