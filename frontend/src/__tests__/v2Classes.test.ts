/**
 * The app is on the v2 design system (docs/DESIGN.md). This fails if a v1
 * shadcn colour, radius, shadow or font class is used in an app file. The
 * public pages keep their own values by design, so they are out of scope.
 * PENDING lists the files still being moved; each move removes its lines,
 * and the list ends empty.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..')

/** The public pages (landing, FAQ, sign-in) and their shell keep their own type and colour. */
const PUBLIC = [
  'pages/LandingPage.tsx',
  'pages/FaqPage.tsx',
  'pages/SignInPage.tsx',
  'components/layout/SiteShell.tsx',
  'components/landing/'
]

const PENDING: string[] = [
  'components/bookings/AddMessageForm.tsx',
  'components/bookings/ApplicationsCard.tsx',
  'components/bookings/BookingJourney.tsx',
  'components/bookings/BookingPipelineFlow.tsx',
  'components/bookings/CaseActionSheet.tsx',
  'components/bookings/CaseDetails.tsx',
  'components/bookings/CaseHeader.tsx',
  'components/bookings/CaseHistory.tsx',
  'components/bookings/CaseViews.tsx',
  'components/bookings/EvidenceLog.tsx',
  'components/bookings/LatestMessage.tsx',
  'components/bookings/MessagesPanel.tsx',
  'components/bookings/PlaybooksPanel.tsx',
  'components/bookings/RecordUpdateForm.tsx',
  'components/bookings/RenovationField.tsx',
  'components/bookings/SignalsPanel.tsx',
  'components/bookings/StageTracker.tsx',
  'components/bookings/TaskCell.tsx',
  'components/bookings/TasksPanel.tsx',
  'components/bookings/WaitingOn.tsx',
  'components/brain/AskPanel.tsx',
  'components/case/ProbabilityBar.tsx',
  'components/charts/ChartTooltipContent.tsx',
  'components/documents/DocumentsList.tsx',
  'components/forecast/ReportPane.tsx',
  'components/import/DirectTableImport.tsx',
  'components/import/SheetReview.tsx',
  'components/import/UnitAutocompleteInput.tsx',
  'components/manager/ManagerCard.tsx',
  'components/sales-chart/interior/InteriorScene.tsx',
  'components/sales-chart/SalesChartBuilding.tsx',
  'components/sales-chart/unitTone.tsx',
  'components/StatCard.tsx',
  'components/ui/separator.tsx',
  'pages/NotFoundPage.tsx'
]

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path)
    return path.endsWith('.tsx') ? [path] : []
  })
}

/** A v1 token class at the start of a class name (after a space, quote or variant colon), never inside `v2-…`. */
const V1 =
  /(?:^|[\s"'`:])(?:text|bg|border|ring|decoration|divide|outline)-(?:muted-foreground|foreground|muted|background|card|card-border|card-foreground|primary|primary-foreground|secondary|accent|destructive|border|input|popover|selected|ring|inverse|skeleton)\b|(?:^|[\s"'`:])(?:bg|text|border)-status-|(?:^|[\s"'`:])rounded-(?:sm|md|lg|xl)\b|(?:^|[\s"'`:])(?:shadow-card|font-mono|font-serif)\b/

const withoutComments = (code: string) =>
  code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^\s*\/\/.*$/gm, '')

describe('v2 classes', () => {
  it('uses no v1 class in an app file', () => {
    const offenders = sources(SRC)
      .map((file) => relative(SRC, file))
      .filter((file) => !PUBLIC.some((path) => file.startsWith(path)) && !PENDING.includes(file))
      .flatMap((file) =>
        withoutComments(readFileSync(join(SRC, file), 'utf8'))
          .split('\n')
          .filter((line) => V1.test(line))
          .map((line) => `${file}: ${line.trim().slice(0, 80)}`)
      )
    expect(offenders).toEqual([])
  })

  it('lists no file as pending that is already clean or gone', () => {
    const clean = PENDING.filter((file) => {
      try {
        return !withoutComments(readFileSync(join(SRC, file), 'utf8'))
          .split('\n')
          .some((line) => V1.test(line))
      } catch {
        return true
      }
    })
    expect(clean).toEqual([])
  })
})
