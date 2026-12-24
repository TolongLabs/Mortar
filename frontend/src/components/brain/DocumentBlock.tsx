/** A piece of writing the person will use elsewhere, to read, edit and copy. */
import type { DocumentBlock as DocumentBlockData } from '@/lib/api'
import { BlockFrame } from './DrawingBlock'

export const heardDocument = ({ title }: DocumentBlockData): string => `${title} is ready to copy.`

export function DocumentBlock({ block }: { block: DocumentBlockData }) {
  return (
    <BlockFrame kind="document" label={block.title}>
      <h3 className="text-[15px] leading-[22px] font-medium tracking-[-0.01em] text-pretty">{block.title}</h3>
    </BlockFrame>
  )
}
