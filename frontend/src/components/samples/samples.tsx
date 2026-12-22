/**
 * Demo samples: real synthetic files bundled under `public/samples/`, so a
 * presenter can show import, paste and upload without carrying files. A sample
 * goes through the same path as a file the person picked; nothing is faked.
 */
import { Eye, FlaskConical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

export interface SampleFile {
  name: string
  href: string
  type: string
}

export const SAMPLE_SHEET: SampleFile = {
  name: 'sample-booking-sheet.csv',
  href: '/samples/sample-booking-sheet.csv',
  type: 'text/csv'
}

/** A payslip for BK-9003 and a letter of offer for BK-9002, both scanned. */
export const SAMPLE_DOCUMENTS: SampleFile[] = [
  { name: 'payslip.scanned.pdf', href: '/samples/payslip.scanned.pdf', type: 'application/pdf' },
  { name: 'letter_of_offer.scanned.pdf', href: '/samples/letter_of_offer.scanned.pdf', type: 'application/pdf' }
]

/** Fetches a bundled sample as a `File`, exactly as a file input would hand it over. */
export async function loadSample(sample: SampleFile): Promise<File> {
  const res = await fetch(sample.href)
  if (!res.ok) throw new Error('The example could not be loaded. Try again.')
  return new File([await res.blob()], sample.name, { type: sample.type })
}

/** The quiet secondary button that loads a sample. */
export function UseSampleButton({
  onClick,
  disabled,
  label = 'Fill An Example'
}: {
  onClick: () => void
  disabled?: boolean
  label?: string
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={disabled}
      onClick={onClick}
      className="motion-reduce:transition-none"
    >
      <FlaskConical aria-hidden="true" className="size-4" />
      {label}
    </Button>
  )
}

/** An icon button that opens the real sample file in a new tab, as evidence. */
export function PreviewSampleLink({ sample }: { sample: SampleFile }) {
  const label = `Preview ${sample.name}`
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button asChild variant="ghost" size="icon-sm" className="motion-reduce:transition-none">
            <a href={sample.href} target="_blank" rel="noopener noreferrer" aria-label={label}>
              <Eye aria-hidden="true" />
            </a>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Open The File In A New Tab</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
