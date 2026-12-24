import { useState } from 'react'

/**
 * The last value that was not null, so a closing panel keeps its words until it is gone. Pass a value that keeps its
 * identity between renders, such as `props` or a prop, never an object made in the same render.
 */
export function useLast<T>(value: T | null): T | null {
  const [last, setLast] = useState(value)
  if (value !== null && value !== last) setLast(value)
  return value ?? last
}
