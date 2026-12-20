import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import type { EspaItemView } from '@/lib/api'

export function DeleteRequestDialog({
  item,
  busy,
  onConfirm,
  onClose
}: {
  item: EspaItemView | null
  busy: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete And Request A New Document?</DialogTitle>
          <DialogDescription>
            {item ? `${item.label} will be cleared. ` : ''}Mortar adds a message for you to send. You can undo this for
            24 hours.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Keep It
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={onConfirm}>
            Delete And Request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
