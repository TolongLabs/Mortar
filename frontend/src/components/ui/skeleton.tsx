import { cn } from '@/lib/utils'

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-v2-sm bg-v2-hover animate-pulse', className)} {...props} />
}

export { Skeleton }
