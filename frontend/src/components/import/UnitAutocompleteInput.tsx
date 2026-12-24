/**
 * UnitAutocompleteInput: Searchable dropdown input for selecting unsold project units.
 *
 * Requirements:
 * - Drops down all units in the building range that have not been sold/booked yet.
 * - Filters in real-time as the user keys in characters (words/numbers).
 * - Keyboard navigation (ArrowDown, ArrowUp, Enter, Escape).
 * - Direct text entry allowed for fast manual typing.
 */

import { useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

interface UnitAutocompleteInputProps {
  id?: string
  value: string
  onChange: (val: string) => void
  availableUnits: string[]
  placeholder?: string
  className?: string
  hasError?: boolean
  isReady?: boolean
  disabled?: boolean
}

export function UnitAutocompleteInput({
  id,
  value,
  onChange,
  availableUnits,
  placeholder = 'e.g. A-12-08',
  className,
  hasError,
  isReady,
  disabled
}: UnitAutocompleteInputProps) {
  const [open, setOpen] = useState(false)
  const [held, setHeld] = useState('')
  const [highlightIndex, setHighlightIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const typed = value.trim().toUpperCase()
  // The list keeps its rows while it leaves, after a pick has changed the field.
  const query = open ? typed : held

  // Filter available units matching the typed query
  const filteredUnits = useMemo(() => {
    if (!query) return availableUnits
    return availableUnits.filter((u) => u.toUpperCase().includes(query))
  }, [availableUnits, query])

  const safeHighlightIndex = Math.min(highlightIndex, Math.max(0, filteredUnits.length - 1))

  const close = () => {
    setHeld(typed)
    setOpen(false)
  }

  const handleSelectUnit = (unit: string) => {
    onChange(unit)
    close()
    inputRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      setOpen(true)
      return
    }

    if (!open) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlightIndex((prev) => Math.min(prev + 1, Math.min(filteredUnits.length - 1, 49)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightIndex((prev) => Math.max(prev - 1, 0))
    } else if (e.key === 'Enter') {
      if (filteredUnits.length > 0 && safeHighlightIndex >= 0 && safeHighlightIndex < filteredUnits.length) {
        e.preventDefault()
        handleSelectUnit(filteredUnits[safeHighlightIndex])
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }

  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <div ref={containerRef} className="relative flex w-full items-center">
          <Input
            id={id}
            ref={inputRef}
            type="text"
            value={value}
            disabled={disabled}
            onChange={(e) => {
              setHighlightIndex(0)
              onChange(e.target.value)
              if (!open) setOpen(true)
            }}
            onFocus={() => {
              if (!disabled) setOpen(true)
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className={cn(
              'h-8 text-xs font-v2-mono font-medium pr-7',
              hasError && 'border-v2-danger-fg text-v2-danger-fg',
              isReady && 'border-v2-positive-fg',
              className
            )}
            autoComplete="off"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
          />

          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  tabIndex={-1}
                  disabled={disabled}
                  onClick={() => (open ? close() : setOpen(true))}
                  aria-label={open ? 'Close Unit Dropdown' : 'Show Unsold Units'}
                  className="absolute right-1 size-6 p-0 text-v2-text-muted hover:bg-transparent hover:text-v2-text"
                >
                  <ChevronDown
                    className={cn('size-3.5 transition-transform duration-[var(--motion-fast)]', open && 'rotate-180')}
                  />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{open ? 'Close Unit Dropdown' : 'Show Unsold Units'}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </PopoverAnchor>

      <PopoverContent
        align="start"
        aria-label="Unsold Units"
        className="max-h-60 w-(--radix-popover-trigger-width) min-w-64 overflow-hidden p-0"
        // The field keeps focus the whole time, so typing never stops.
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => !containerRef.current?.contains(e.target as Node) && close()}
      >
        {/* Header summary */}
        <div className="flex items-center justify-between border-b border-v2-hairline bg-v2-surface-muted px-2.5 py-1.5 text-[11px]">
          <div className="flex items-center gap-1.5 font-medium text-v2-text-muted">
            <Search className="size-3 text-v2-text" />
            <span>{query ? `Matching "${query}"` : 'Unsold Units'}</span>
          </div>
          <span className="rounded border border-v2-hairline bg-v2-hover px-1.5 py-0.5 font-v2-mono text-[10px] font-medium text-v2-text">
            {filteredUnits.length} available
          </span>
        </div>

        {/* Scrollable unit list */}
        <div className="max-h-52 divide-y divide-v2-hairline overflow-y-auto p-1">
          {filteredUnits.length === 0 ? (
            <div className="p-3 text-center text-xs text-v2-text-muted">
              <p className="font-medium text-v2-text">No unsold units found</p>
              <p className="mt-0.5 text-[10px]">
                {query ? `No units match "${query}" in this range` : 'All units in this range are already booked'}
              </p>
            </div>
          ) : (
            filteredUnits.slice(0, 50).map((unit, idx) => {
              const isSelected = unit.toUpperCase() === query
              const isHighlighted = idx === safeHighlightIndex

              return (
                <Button
                  key={unit}
                  type="button"
                  variant="ghost"
                  size="sm"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelectUnit(unit)}
                  className={cn(
                    'flex h-auto w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs font-normal transition-colors cursor-pointer',
                    isHighlighted ? 'bg-v2-hover text-v2-text' : 'hover:bg-v2-hover text-v2-text',
                    isSelected && 'font-medium text-v2-text'
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    {isSelected ? (
                      <Check className="size-3 shrink-0 text-v2-text" />
                    ) : (
                      <span className="size-1.5 shrink-0 rounded-full bg-v2-positive-fg" />
                    )}
                    <span className="font-v2-mono font-medium">{unit}</span>
                  </div>

                  <span className="font-sans text-[10px] text-v2-text-muted">Unsold</span>
                </Button>
              )
            })
          )}

          {filteredUnits.length > 50 && (
            <div className="bg-v2-surface-muted p-1.5 text-center text-[10px] text-v2-text-muted">
              + {filteredUnits.length - 50} more units. Type words or numbers to filter.
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
