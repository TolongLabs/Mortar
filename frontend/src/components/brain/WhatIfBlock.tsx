/** The past pace carried on beside the same months at another pace, with a slider for the change. */
import type { WhatIfBlock as WhatIfBlockData } from '@/lib/api'
import { BlockFooter, BlockFrame } from './DrawingBlock'

export const heardWhatIf = ({ takeaway }: WhatIfBlockData): string => takeaway

export function WhatIfBlock({ block, onNavigate }: { block: WhatIfBlockData; onNavigate?: () => void }) {
  return (
    <BlockFrame kind="what_if" label="What If">
      <BlockFooter drawnAt={block.drawnAt} to="/bookings" linkLabel="Open Bookings" onNavigate={onNavigate} />
    </BlockFrame>
  )
}
