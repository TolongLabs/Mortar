import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { documentFileUrl } from '@/lib/api'
import type { EspaItemView } from './types'

export function EyeSheet({ item, onClose }: { item: EspaItemView | null; onClose: () => void }) {
  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" aria-describedby={undefined}>
        {item && (
          <>
            <SheetHeader>
              <SheetTitle>{item.label}</SheetTitle>
              <SheetDescription>What Mortar read from the document.</SheetDescription>
            </SheetHeader>
            <dl className="space-y-3 px-4 text-[14px]">
              <div>
                <dt className="text-[13px] text-v2-text-secondary">Value</dt>
                <dd className="wrap-anywhere font-v2-mono text-[13px] text-v2-text">{item.value ?? 'Not Found Yet'}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-v2-text-secondary">Document</dt>
                <dd className="wrap-anywhere text-v2-text">{item.documentName ?? 'Document'}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-v2-text-secondary">Ticked By</dt>
                <dd className="text-v2-text">
                  {item.state !== 'ticked' ? 'Not Ticked Yet' : item.by === 'mortar' ? 'Mortar' : 'A Person'}
                </dd>
              </div>
            </dl>
            {item.documentId && (
              <div className="px-4 pt-4">
                <Button asChild variant="secondary">
                  <a href={documentFileUrl(item.documentId)} target="_blank" rel="noreferrer">
                    Open Document
                  </a>
                </Button>
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
