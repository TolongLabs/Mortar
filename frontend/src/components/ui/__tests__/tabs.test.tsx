/** #838: tabs are the app's pill switch, and still real tabs. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../tabs'

afterEach(cleanup)

const pillIn = () =>
  screen.getAllByRole('tab').flatMap((tab) => (tab.querySelector('[aria-hidden="true"]') ? [tab.textContent] : []))

it('draws one pill, in the chosen tab, and moves it with the choice', () => {
  render(
    <Tabs defaultValue="one">
      <TabsList aria-label="Views">
        <TabsTrigger value="one">One</TabsTrigger>
        <TabsTrigger value="two">Two</TabsTrigger>
      </TabsList>
      <TabsContent value="one">First</TabsContent>
      <TabsContent value="two">Second</TabsContent>
    </Tabs>
  )
  expect(pillIn()).toEqual(['One'])
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Two' }), { button: 0 })
  expect(pillIn()).toEqual(['Two'])
  expect(screen.getByRole('tab', { name: 'Two' }).getAttribute('aria-selected')).toBe('true')
  expect(screen.getByRole('tabpanel').textContent).toBe('Second')
})

it('follows the value a page sets', () => {
  const page = (value: string) => (
    <Tabs value={value}>
      <TabsList>
        <TabsTrigger value="one">One</TabsTrigger>
        <TabsTrigger value="two">Two</TabsTrigger>
      </TabsList>
    </Tabs>
  )
  const { rerender } = render(page('one'))
  expect(pillIn()).toEqual(['One'])
  rerender(page('two'))
  expect(pillIn()).toEqual(['Two'])
})
