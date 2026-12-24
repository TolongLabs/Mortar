import * as React from 'react'
import { Slider as SliderPrimitive } from 'radix-ui'

import { cn } from '@/lib/utils'

/** One value on a track. The name and the words for the value go on the thumb, which is what has the slider role. */
function Slider({
  className,
  thumbProps,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  thumbProps?: React.ComponentProps<typeof SliderPrimitive.Thumb>
}) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      className={cn(
        'relative flex h-6 w-full touch-none items-center select-none data-[disabled]:opacity-50',
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track data-slot="slider-track" className="relative h-1.5 w-full grow rounded-full bg-v2-hover">
        <SliderPrimitive.Range data-slot="slider-range" className="absolute h-full rounded-full bg-v2-text-muted" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        data-slot="slider-thumb"
        // The wider invisible ring is what a finger hits.
        className="relative block size-5 shrink-0 rounded-full border-2 border-v2-surface bg-v2-primary shadow-v2-raised outline-none before:absolute before:-inset-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus"
        {...thumbProps}
      />
    </SliderPrimitive.Root>
  )
}

export { Slider }
