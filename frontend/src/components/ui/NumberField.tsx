import { useId, useState, type ComponentProps } from 'react'
import { readNumberText, roundedNotice } from '@mortar/core'
import { Input } from '@/components/ui/input'

type Props = Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'inputMode'> & {
  /** The saved number; `NaN` while the text typed is not a usable number. */
  value: number
  /** Called with the number typed, or `NaN` when the text is refused (the message shows under the field). */
  onValue: (value: number) => void
  /** Money fields accept decimals and round to whole RM, saying so; counts refuse them. */
  decimals?: boolean
  /** Wording for the rounding note, for example "Price". */
  noun?: string
}

/** A number input that keeps what was typed and refuses or flags it, never rewrites it silently. */
export function NumberField({ value, onValue, decimals = false, noun = 'Value', ...rest }: Props) {
  const [text, setText] = useState<string | null>(null)
  const noteId = useId()
  const parsed = text === null ? null : readNumberText(text, { decimals })
  const inSync = parsed === null || (parsed.ok ? parsed.value === value : Number.isNaN(value))
  const shown = text !== null && inSync ? text : Number.isFinite(value) ? String(value) : ''
  const view = text !== null && inSync ? parsed : null
  const message = view && !view.ok ? view.message : null
  const note = view?.ok && view.rounded ? roundedNotice(noun, view.rounded.from, view.rounded.to) : null
  return (
    <>
      <Input
        {...rest}
        inputMode={decimals ? 'decimal' : 'numeric'}
        value={shown}
        aria-invalid={message ? true : undefined}
        aria-describedby={message || note ? noteId : undefined}
        onChange={(event) => {
          const next = event.target.value
          setText(next)
          const read = readNumberText(next, { decimals })
          onValue(read.ok ? read.value : Number.NaN)
        }}
      />
      {message || note ? (
        <p
          id={noteId}
          role={message ? 'alert' : 'status'}
          className={`mt-1 text-[13px] ${message ? 'text-v2-danger-fg' : 'text-v2-text-secondary'}`}
        >
          {message ?? note}
        </p>
      ) : null}
    </>
  )
}
