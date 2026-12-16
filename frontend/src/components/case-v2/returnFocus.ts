/** For a dialog opened from a menu, whose item is gone by the time the dialog closes. */
export function returnFocus(to?: () => HTMLElement | null) {
  return (event: Event) => {
    const target = to?.()
    if (!target) return
    event.preventDefault()
    target.focus()
  }
}
