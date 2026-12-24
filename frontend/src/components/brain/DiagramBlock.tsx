/** Steps, owners, dates, causes or priorities the model set out and the server checked, drawn as SVG. */
import type { DiagramBlock as DiagramBlockData } from '@/lib/api'
import { BlockFooter, BlockFrame } from './DrawingBlock'

/** The drawing in words, for the announcement. */
export const heardDiagram = ({ title }: DiagramBlockData): string => `${title}.`

export function DiagramBlock({ block }: { block: DiagramBlockData; onNavigate?: () => void }) {
  return (
    <BlockFrame kind="diagram" label={block.title}>
      <h3 className="text-[15px] leading-[22px] font-medium tracking-[-0.01em] text-pretty">{block.title}</h3>
      <BlockFooter drawnAt={block.drawnAt} />
    </BlockFrame>
  )
}
