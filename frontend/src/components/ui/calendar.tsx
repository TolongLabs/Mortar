import * as React from 'react'
import { cn } from '@/lib/utils'
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { DayPicker, getDefaultClassNames, type DayButton } from 'react-day-picker'

import { Button, buttonVariants } from '@/components/ui/button'

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = 'label',
  buttonVariant = 'ghost',
  weekStartsOn = 1,
  formatters,
  components,
  ...props
}: React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: React.ComponentProps<typeof Button>['variant']
}) {
  const defaultClassNames = getDefaultClassNames()

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      weekStartsOn={weekStartsOn}
      className={cn(
        'group/calendar rounded-v2-lg border border-v2-hairline bg-v2-surface p-2 font-v2-sans text-v2-text shadow-v2-overlay [--cell-size:36px]',
        '[:is([data-slot=card-content],[data-slot=popover-content])_&]:border-0 [:is([data-slot=card-content],[data-slot=popover-content])_&]:bg-transparent [:is([data-slot=card-content],[data-slot=popover-content])_&]:shadow-none',
        String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
        String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
        className
      )}
      captionLayout={captionLayout}
      formatters={{
        formatMonthDropdown: (date) => date.toLocaleString('default', { month: 'short' }),
        ...formatters
      }}
      classNames={{
        root: cn('w-fit', defaultClassNames.root),
        months: cn('relative flex flex-col gap-4 md:flex-row', defaultClassNames.months),
        month: cn('flex w-full flex-col gap-4', defaultClassNames.month),
        nav: cn('absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1', defaultClassNames.nav),
        button_previous: cn(
          buttonVariants({ variant: buttonVariant, size: 'icon-sm' }),
          'transition-none aria-disabled:text-v2-text-muted motion-safe:transition-colors',
          defaultClassNames.button_previous
        ),
        button_next: cn(
          buttonVariants({ variant: buttonVariant, size: 'icon-sm' }),
          'transition-none aria-disabled:text-v2-text-muted motion-safe:transition-colors',
          defaultClassNames.button_next
        ),
        month_caption: cn(
          'flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)',
          defaultClassNames.month_caption
        ),
        dropdowns: cn(
          'flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium',
          defaultClassNames.dropdowns
        ),
        dropdown_root: cn(
          'relative rounded-v2-sm border border-v2-strong has-focus-visible:border-v2-focus',
          defaultClassNames.dropdown_root
        ),
        dropdown: cn('absolute inset-0 bg-v2-surface opacity-0', defaultClassNames.dropdown),
        caption_label: cn(
          'text-sm font-medium select-none',
          captionLayout === 'label'
            ? ''
            : 'flex h-8 items-center gap-1 rounded-v2-sm pr-1 pl-2 [&>svg]:size-4 [&>svg]:text-v2-text-muted',
          defaultClassNames.caption_label
        ),
        month_grid: cn('w-full border-collapse', defaultClassNames.month_grid),
        weekdays: cn('flex', defaultClassNames.weekdays),
        weekday: cn(
          'flex-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-v2-text-muted select-none',
          defaultClassNames.weekday
        ),
        week: cn('mt-2 flex w-full', defaultClassNames.week),
        week_number_header: cn('w-(--cell-size) select-none', defaultClassNames.week_number_header),
        week_number: cn('text-xs leading-4 text-v2-text-muted select-none', defaultClassNames.week_number),
        day: cn('group/day relative size-(--cell-size) shrink-0 p-0 text-center select-none', defaultClassNames.day),
        range_start: cn('rounded-l-full bg-v2-hover', defaultClassNames.range_start),
        range_middle: cn('bg-v2-hover', defaultClassNames.range_middle),
        range_end: cn('rounded-r-full bg-v2-hover', defaultClassNames.range_end),
        today: cn('font-medium text-v2-text-accent', defaultClassNames.today),
        outside: cn('text-v2-text-muted', defaultClassNames.outside),
        disabled: cn('text-v2-text-muted line-through', defaultClassNames.disabled),
        hidden: cn('invisible', defaultClassNames.hidden),
        ...classNames
      }}
      components={{
        Root: ({ className, rootRef, ...props }) => {
          return <div data-slot="calendar" ref={rootRef} className={cn(className)} {...props} />
        },
        Chevron: ({ className, orientation, ...props }) => {
          if (orientation === 'left') {
            return <ChevronLeftIcon className={cn('size-4', className)} {...props} />
          }

          if (orientation === 'right') {
            return <ChevronRightIcon className={cn('size-4', className)} {...props} />
          }

          return <ChevronDownIcon className={cn('size-4', className)} {...props} />
        },
        DayButton: CalendarDayButton,
        WeekNumber: ({ children, ...props }) => {
          return (
            <td {...props}>
              <div className="flex size-(--cell-size) items-center justify-center text-center">{children}</div>
            </td>
          )
        },
        ...components
      }}
      {...props}
    />
  )
}

function CalendarDayButton({ className, day, modifiers, ...props }: React.ComponentProps<typeof DayButton>) {
  const defaultClassNames = getDefaultClassNames()

  const ref = React.useRef<HTMLButtonElement>(null)
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus()
  }, [modifiers.focused])

  return (
    <button
      ref={ref}
      type="button"
      data-day={day.date.toLocaleDateString()}
      data-selected-single={
        modifiers.selected && !modifiers.range_start && !modifiers.range_end && !modifiers.range_middle
      }
      data-range-start={modifiers.range_start}
      data-range-end={modifiers.range_end}
      data-range-middle={modifiers.range_middle}
      className={cn(
        'flex size-(--cell-size) items-center justify-center rounded-full text-sm leading-none hover:bg-v2-hover motion-safe:transition-colors motion-safe:duration-[var(--motion-fast)]',
        'data-[range-end=true]:bg-v2-primary data-[range-end=true]:text-v2-on-primary data-[range-start=true]:bg-v2-primary data-[range-start=true]:text-v2-on-primary data-[selected-single=true]:bg-v2-primary data-[selected-single=true]:text-v2-on-primary',
        'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus disabled:pointer-events-none disabled:text-v2-text-muted disabled:line-through',
        defaultClassNames.day,
        className
      )}
      {...props}
    />
  )
}

export { Calendar, CalendarDayButton }
