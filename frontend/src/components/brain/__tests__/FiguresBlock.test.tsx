import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { FiguresBlock as FiguresBlockData } from '@/lib/api'
import { FiguresBlock } from '../FiguresBlock'

const line = (texts: string[]) => {
  const rows = texts.map((text, i) => ({ label: `Point ${i + 1}`, values: [{ text, value: i + 1 }] }))
  const block = { kind: 'figures', title: 'By Month', form: 'line', columns: [], rows, drawnAt: '2026-12-24T04:00:00Z' }
  return render(<FiguresBlock block={block as FiguresBlockData} />, { wrapper: MemoryRouter }).unmount
}
const list = () => screen.queryByRole('button', { name: 'Every Figure' }) ?? screen.queryByText('Every Figure')

describe('a line with more figures than a phone has room for', () => {
  it('lists every figure, for many points and for long amounts', () => {
    let close = line(['1', '2', '3', '4', '5', '6'])
    expect(list()).toBeNull()
    close()
    close = line(['1', '2', '3', '4', '5', '6', '7'])
    expect(list()).toBeTruthy()
    close()
    line(Array.from({ length: 6 }, () => 'RM 612,800'))
    expect(list()).toBeTruthy()
  })
})
