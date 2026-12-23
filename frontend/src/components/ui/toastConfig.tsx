/**
 * App-wide toast notifier wrapper around `react-hot-toast`.
 *
 * Wraps each toast variant (success / error / warning / info / loading) with
 * project-consistent styling and options (surface, icon, duration, position) so the
 * rest of the codebase can call `notify.success('...')` without re-specifying.
 *
 * `notify.success` ALSO pushes a persistent entry into `notificationStore` so
 * successful actions appear in the bell-icon popover. The other variants are
 * transient-only.
 */

import toast from 'react-hot-toast'
import type { Toast, ToastOptions } from 'react-hot-toast'
import { CircleCheck, CircleAlert, AlertTriangle, Info, Loader2 } from 'lucide-react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { notificationStore } from '@/lib/notificationStore'

/** Shared visual style applied to every toast variant. */
const BASE_STYLE: React.CSSProperties = {
  background: 'var(--v2-inverse)',
  color: 'var(--v2-on-primary)',
  border: 'none',
  borderRadius: 'var(--radius-v2-lg)',
  boxShadow: 'var(--shadow-v2-overlay)',
  width: '100%',
  maxWidth: 360,
  minHeight: 48,
  padding: 16,
  gap: 12,
  fontFamily: 'var(--font-v2-sans)',
  fontWeight: 500,
  fontSize: 14,
  lineHeight: '20px',
  letterSpacing: '-0.07px',
  // Clear ToastBar's inline animation so the motion utilities can take over.
  animation: undefined
}

/** Default `ToastOptions` reused by every variant. */
const baseOptions: ToastOptions = {
  duration: 2500,
  style: BASE_STYLE,
  className: [
    '[&>[role=status]]:m-0! [&>[role=status]]:min-w-0 [&>[role=status]]:justify-start',
    'animate-in fade-in-0 fill-mode-forwards motion-safe:slide-in-from-bottom-[12px]',
    '[animation-duration:var(--motion-base)] [animation-timing-function:var(--ease-out)]',
    'has-data-[toast-exiting]:animate-out has-data-[toast-exiting]:fade-out-0',
    'has-data-[toast-exiting]:[animation-duration:var(--motion-fast)] has-data-[toast-exiting]:ease-in',
    'motion-reduce:[animation-duration:var(--motion-fast)]!'
  ].join(' '),
  position: 'bottom-center'
}

const renderMessage =
  (message: string) =>
  ({ visible }: Toast) => (
    <span data-toast-exiting={visible ? undefined : ''} className="wrap-anywhere">
      {message}
    </span>
  )

const ICON_CLASS = 'size-5 shrink-0'

function LoadingIcon() {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  return <Loader2 aria-hidden="true" className={reducedMotion ? ICON_CLASS : `${ICON_CLASS} animate-spin`} />
}

/**
 * App-wide toast facade. Each variant fires a transient `react-hot-toast`
 * notification; `success` additionally records a persistent entry in the
 * notification bell store.
 */
export const notify = {
  // `href` is required so a caller must say where the notification opens: the case it is about,
  // else the page it happened on, or `null` when there is nothing to open.
  success: (message: string, options: { href: string | null }) => {
    notificationStore.push('Success', message, options.href ?? undefined)
    return toast.success(renderMessage(message), {
      ...baseOptions,
      icon: <CircleCheck aria-hidden="true" className={ICON_CLASS} />
    })
  },

  error: (message: string) =>
    toast.error(renderMessage(message), {
      ...baseOptions,
      duration: 4000,
      icon: <CircleAlert aria-hidden="true" className={ICON_CLASS} />
    }),

  warning: (message: string) =>
    toast(renderMessage(message), {
      ...baseOptions,
      icon: <AlertTriangle aria-hidden="true" className={ICON_CLASS} />
    }),

  info: (message: string) =>
    toast(renderMessage(message), {
      ...baseOptions,
      icon: <Info aria-hidden="true" className={ICON_CLASS} />
    }),

  loading: (message: string) =>
    toast.loading(renderMessage(message), {
      ...baseOptions,
      icon: <LoadingIcon />,
      duration: Infinity
    }),

  dismiss: toast.dismiss,

  /** Takes every toast off the screen at once. */
  clear: () => toast.remove()
}
