import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'

import { cn } from '@/lib/utils'

const primary = 'bg-v2-primary text-v2-on-primary hover:bg-v2-primary-hover'
const secondary = 'border border-v2-strong bg-v2-surface text-v2-text hover:bg-v2-hover'

const buttonStyles = cva(
  [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-v2-sans font-medium select-none',
    'transition-[background-color,border-color,color,scale] duration-[var(--motion-fast)] ease-[var(--ease-out)]',
    'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus',
    'motion-safe:active:scale-[0.98]',
    'disabled:cursor-not-allowed disabled:bg-v2-hover disabled:text-v2-text-muted disabled:border-transparent disabled:shadow-none',
    '[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0'
  ],
  {
    variants: {
      variant: {
        default: primary,
        primary,
        accent: 'bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover',
        secondary,
        outline: secondary,
        ghost: 'text-v2-text hover:bg-v2-hover',
        // For controls that are not actions: sort headers, page numbers, whole rows and fold titles.
        bare: 'text-v2-text hover:bg-v2-hover',
        destructive: 'border border-v2-strong bg-v2-surface text-v2-danger-fg hover:bg-v2-hover',
        raised: 'bg-v2-surface text-v2-text shadow-v2-raised hover:bg-v2-hover',
        chip: [
          'border border-v2-hairline bg-v2-surface text-v2-text hover:bg-v2-hover',
          'not-disabled:aria-pressed:border-transparent not-disabled:aria-pressed:bg-v2-inverse not-disabled:aria-pressed:text-v2-on-primary',
          'not-disabled:data-[state=on]:border-transparent not-disabled:data-[state=on]:bg-v2-inverse not-disabled:data-[state=on]:text-v2-on-primary'
        ],
        // One option of a v2/Glass Control Segmented (Figma 169:14841): the chosen option is a white raised pill.
        segment: [
          'px-4 text-v2-text-secondary hover:text-v2-text',
          'not-disabled:aria-pressed:bg-v2-surface not-disabled:aria-pressed:text-v2-text not-disabled:aria-pressed:shadow-v2-raised'
        ]
      },
      size: {
        default: 'text-[14px] leading-5 tracking-[-0.07px]',
        sm: 'text-[12px] leading-4',
        lg: 'text-[14px] leading-5',
        icon: '[&_svg]:size-5',
        'icon-sm': '[&_svg]:size-4'
      }
    },
    // A ghost button with words rests on a tint of the text colour, so it reads as a button on any surface.
    compoundVariants: [{ variant: 'ghost', size: ['default', 'sm', 'lg'], class: 'bg-v2-text/6 hover:bg-v2-text/10' }],
    defaultVariants: {
      variant: 'default'
    }
  }
)

const buttonLayout = {
  default: 'h-9 px-4',
  sm: 'h-8 px-3',
  lg: 'h-11 px-5',
  icon: 'size-9 p-0',
  'icon-sm': 'size-8 p-0'
}

function buttonVariants({
  variant,
  size = variant === 'chip' || variant === 'segment' ? 'sm' : 'default',
  ...props
}: NonNullable<Parameters<typeof buttonStyles>[0]> = {}) {
  return cn(size && buttonLayout[size], buttonStyles({ variant, size, ...props }))
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
  loading?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading, children, ...props }, ref) => {
    const classes = buttonVariants({ variant, size, className })

    if (asChild) {
      return (
        <Slot className={classes} ref={ref} {...props}>
          {children}
        </Slot>
      )
    }

    return (
      <button
        className={classes}
        ref={ref}
        {...props}
        disabled={props.disabled || loading}
        aria-busy={loading ? true : props['aria-busy']}
      >
        {loading && <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />}
        {children}
      </button>
    )
  }
)
Button.displayName = 'Button'

export { Button, buttonVariants }
