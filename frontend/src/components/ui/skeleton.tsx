import { cn } from '@/lib/utils'

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-v2-sm bg-v2-hover motion-safe:animate-pulse motion-safe:[animation-duration:1200ms]',
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
