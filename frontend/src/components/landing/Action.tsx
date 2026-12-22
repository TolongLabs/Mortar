import { Link } from 'react-router-dom'

/** A label that rolls over on hover (see .l-roll). */
export function Roll({ children }: { children: string }) {
  return (
    <span className="l-roll" data-label={children}>
      <span>{children}</span>
    </span>
  )
}

/** The coral way in to Mortar. The top bar holds one and the closing section takes it over. */
export function SignIn(props: { 'data-close-sign-in'?: boolean }) {
  return (
    <Link to="/sign-in" className="l-action" {...props}>
      <Roll>Sign In</Roll>
    </Link>
  )
}
