import * as React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Tabs as TabsPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

/** The app's switch: a quiet track with one white raised pill, as in the sidebar's switches. */
export const PILL_TRACK = 'isolate flex max-w-full gap-1 rounded-v2-sm bg-v2-hover p-1'
export const PILL_OPTION =
  'relative inline-flex h-7 items-center justify-center gap-1.5 rounded-v2-xs px-3 font-v2-sans text-[12px] font-medium leading-4 whitespace-nowrap outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus disabled:pointer-events-none disabled:text-v2-text-muted'

/** The chosen option draws the pill. Options of one switch share an `id`, so it slides when `chosen` changes. */
export function SlidingPill({
  id,
  chosen,
  className = 'rounded-v2-xs'
}: {
  id: string
  chosen: unknown
  className?: string
}) {
  const reduce = useReducedMotion()
  return (
    <motion.span
      aria-hidden="true"
      layoutId={reduce ? undefined : id}
      layoutDependency={chosen}
      transition={{ duration: 0.12, ease: [0.4, 0, 0.2, 1] }}
      className={cn('absolute inset-0 -z-10 bg-v2-surface shadow-v2-raised', className)}
    />
  )
}

const ActiveTab = React.createContext<{ value?: string; pill: string }>({ pill: '' })

function Tabs({
  className,
  value,
  defaultValue,
  onValueChange,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  const [own, setOwn] = React.useState(defaultValue)
  const pill = React.useId()
  const active = value ?? own
  return (
    <ActiveTab.Provider value={{ value: active, pill }}>
      <TabsPrimitive.Root
        data-slot="tabs"
        className={cn('flex flex-col gap-2', className)}
        value={active}
        onValueChange={(next) => {
          setOwn(next)
          onValueChange?.(next)
        }}
        {...props}
      />
    </ActiveTab.Provider>
  )
}

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn(PILL_TRACK, 'w-fit', className)} {...props} />
}

function TabsTrigger({ className, value, children, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const active = React.useContext(ActiveTab)
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      value={value}
      className={cn(
        PILL_OPTION,
        'shrink-0 text-v2-text-secondary hover:text-v2-text data-[state=active]:text-v2-text [&>span]:font-normal [&>span]:text-v2-text-muted',
        className
      )}
      {...props}
    >
      {active.value === value && <SlidingPill id={active.pill} chosen={value} />}
      {children}
    </TabsPrimitive.Trigger>
  )
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        'flex-1 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus',
        className
      )}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
