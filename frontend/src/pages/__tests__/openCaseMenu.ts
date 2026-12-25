import { fireEvent, screen } from '@testing-library/react'

/** Opens the case page's Add Update or More menu and picks one entry. Returns the menu's button. */
export async function pickFromCaseMenu(menu: 'Add Update' | 'More', entry: string) {
  const trigger = await screen.findByRole('button', { name: menu })
  fireEvent.keyDown(trigger, { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: new RegExp(`^${entry}`) }))
  return trigger
}
