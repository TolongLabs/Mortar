import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { StackedBar, VerticalBars } from '../ReportCharts'

it('shows the bar and segment values on hover', async () => {
  const { rerender } = render(<VerticalBars title="Expected Signings" rows={[{ label: 'This Week', value: 3.4 }]} />)

  fireEvent.pointerMove(screen.getByRole('img').querySelector('span[style]')!, { pointerType: 'mouse' })
  expect((await screen.findByRole('tooltip')).textContent).toBe('This Week 3.4')

  rerender(<StackedBar title="Booking Outcomes" segments={[{ label: 'Signed', value: 3, fill: 'positive' }]} />)

  fireEvent.pointerMove(screen.getByRole('img').querySelector('span[style], [style] span')!, { pointerType: 'mouse' })
  expect((await screen.findByRole('tooltip')).textContent).toBe('Signed 3')
})
