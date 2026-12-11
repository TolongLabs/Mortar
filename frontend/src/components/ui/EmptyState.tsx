import { Button } from '@/components/ui/button'

type EmptyStateProps = {
  title: string
  description: string
  action?: { label: string; onClick: () => void }
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-v2-lg bg-v2-surface p-8 text-center shadow-v2-card">
      <img src="/empty-state-art.svg" alt="" width={160} height={100} className="dark:hidden" />
      <img src="/empty-state-art-dark.svg" alt="" width={160} height={100} className="hidden dark:block" />
      <p className="font-v2-sans text-[17px] leading-6 font-medium tracking-[-0.17px] text-v2-text">{title}</p>
      <p className="v2-body max-w-sm text-v2-text-secondary">{description}</p>
      {action && (
        <Button type="button" variant="secondary" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  )
}
