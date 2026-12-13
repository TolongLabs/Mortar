/**
 * Sheet review: what Mortar read from a booking sheet, before anything is
 * stored. States the columns it could not find, the sheet-wide assumptions,
 * then every row in sheet order: Ready, or To Fix with each reason. Only the
 * ready rows are imported; a row to fix is corrected in the sheet and the
 * sheet dropped again, so the sheet stays the team's record.
 */

import { useState } from 'react'
import { Info } from 'lucide-react'
import { SHEET_FIELD_LABELS, type BookingDraft, type SheetReading, type SheetRow } from '@mortar/core'
import { formatDate, formatRm } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { EmptyState } from '@/components/ui/EmptyState'
import { Pagination, usePagination } from '@/components/ui/Pagination'
import { StatusPill } from '@/components/ui/status-pill'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`

function RowStatus({
  row,
  confirmed,
  onConfirm
}: {
  row: SheetRow
  confirmed: boolean
  onConfirm: (checked: boolean) => void
}) {
  if (row.draft) {
    return (
      <div className="flex flex-col items-start gap-1">
        {row.warnings.length > 0 ? (
          <StatusPill tone="warning">{`Ready, ${plural(row.warnings.length, 'Warning', 'Warnings')}`}</StatusPill>
        ) : (
          <StatusPill tone="positive">Ready</StatusPill>
        )}
        {row.warnings.map((warning) => (
          <span key={warning} className="text-[13px] text-v2-warning-fg">
            {warning}
          </span>
        ))}
        {row.needsConfirm ? (
          <label className="flex items-start gap-2 text-[13px] font-medium text-v2-warning-fg">
            <Checkbox
              checked={confirmed}
              onCheckedChange={(checked) => onConfirm(checked === true)}
              aria-label={`Confirm Row ${row.line} Figures Are Right`}
            />
            <span>These Figures Are Right, Import This Row</span>
          </label>
        ) : null}
      </div>
    )
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <StatusPill tone="danger">To Fix</StatusPill>
      {row.errors.map((error) => (
        <span key={error} className="text-[13px] text-v2-danger-fg">
          {error}
        </span>
      ))}
    </div>
  )
}

export function SheetReview({
  sheet,
  importing,
  onImport
}: {
  sheet: SheetReading
  importing: boolean
  /** Gets the rows to import: ready rows, and flagged rows a person ticked. */
  onImport: (drafts: BookingDraft[]) => void
}) {
  // Ticks belong to one reading of the sheet; a new reading starts with none.
  const [ticks, setTicks] = useState<{ sheet: SheetReading; lines: ReadonlySet<number> }>({
    sheet,
    lines: new Set()
  })
  const confirmed = ticks.sheet === sheet ? ticks.lines : new Set<number>()
  const onConfirm = (line: number, checked: boolean) => {
    const lines = new Set(confirmed)
    if (checked) lines.add(line)
    else lines.delete(line)
    setTicks({ sheet, lines })
  }
  const { pageRows, pagination } = usePagination(sheet.rows)

  if (sheet.headerLine === null) {
    return (
      <EmptyState
        title="No Header Row Found"
        description="Put The Column Names (Unit, Buyer Name, IC Number And So On) In The First Row, Then Drop The Sheet Again."
      />
    )
  }
  if (sheet.missing.length > 0) {
    const found = Object.values(sheet.columns)
    return (
      <Card>
        <CardContent className="flex flex-col gap-2 p-4">
          <h2 className="text-base font-semibold">Columns Not Found</h2>
          <p className="text-sm text-v2-text-secondary">
            The Sheet Needs {sheet.missing.map((f) => SHEET_FIELD_LABELS[f]).join(', ')}. Add{' '}
            {sheet.missing.length === 1 ? 'That Column' : 'Those Columns'} And Drop The Sheet Again.
          </p>
          {found.length > 0 ? (
            <p className="text-[13px] text-v2-text-secondary">
              Read From Row {sheet.headerLine}: {found.join(', ')}.
            </p>
          ) : null}
        </CardContent>
      </Card>
    )
  }
  if (sheet.rows.length === 0) {
    return (
      <EmptyState
        title="No Bookings Under The Header"
        description={`Row ${sheet.headerLine} Holds The Column Names, But No Row Below It Has A Booking.`}
      />
    )
  }

  const readable = sheet.rows.filter((r) => r.draft).length
  const toFix = sheet.rows.length - readable
  const unconfirmed = sheet.rows.filter((r) => r.draft && r.needsConfirm && !confirmed.has(r.line)).length
  const ready = readable - unconfirmed
  const drafts = sheet.rows.flatMap((r) => (r.draft && (!r.needsConfirm || confirmed.has(r.line)) ? [r.draft] : []))

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">Review</h2>
            <StatusPill tone="positive">{ready.toLocaleString()} Ready</StatusPill>
            {toFix > 0 ? <StatusPill tone="warning">{toFix.toLocaleString()} To Fix</StatusPill> : null}
          </div>
          <Button type="button" onClick={() => onImport(drafts)} disabled={ready === 0 || importing}>
            {importing ? 'Importing…' : `Import ${plural(ready || readable, 'Booking', 'Bookings')}`}
          </Button>
        </div>
        {toFix > 0 ? (
          <p className="text-[13px] text-v2-text-secondary">
            Rows To Fix Stay Out Of The Import. Correct Them In The Sheet And Drop It Again; Units Already Imported Are
            Caught As Held.
          </p>
        ) : null}
        {unconfirmed > 0 ? (
          <p className="text-[13px] text-v2-warning-fg">
            {plural(unconfirmed, 'Row Needs', 'Rows Need')} Confirming Below. Unticked Rows Are Left Out Of The Import.
          </p>
        ) : null}
        {sheet.notes.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {sheet.notes.map((note) => (
              <li key={note} className="flex items-center gap-1.5 text-[13px] text-v2-text-secondary">
                <Info aria-hidden="true" className="size-4 shrink-0" />
                {note}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="overflow-hidden rounded-v2-sm border border-v2-hairline">
          <Table className="[&_td]:px-3 [&_th]:px-3">
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">Row</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead>Buyer</TableHead>
                <TableHead>Booked</TableHead>
                <TableHead className="text-right">Value</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.map((row) => (
                <TableRow key={row.line}>
                  <TableCell className="text-right font-v2-mono text-[13px] tabular-nums text-v2-text-muted">
                    {row.line}
                  </TableCell>
                  <TableCell className="font-v2-mono text-[13px] font-medium">{row.unit || '—'}</TableCell>
                  <TableCell className="max-w-44 truncate">{row.buyerName || '—'}</TableCell>
                  <TableCell className="tabular-nums">{formatDate(row.draft?.bookingDate)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRm(row.draft?.priceRm)}</TableCell>
                  <TableCell className="whitespace-normal">
                    <RowStatus
                      row={row}
                      confirmed={confirmed.has(row.line)}
                      onConfirm={(c) => onConfirm(row.line, c)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination {...pagination} />
        </div>
      </CardContent>
    </Card>
  )
}
