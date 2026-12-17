/** #655: the Ask box limit, the 503 line and the busy state. Made-up data only. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, generate } from '@mortar/core'
import { NearbyForecast } from '../NearbyForecast'

const api = vi.hoisted(() => ({ analyseQuestion: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
import { ApiError } from '@/lib/api'

const dataset = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 20 })
const UNAVAILABLE = 'Mortar AI is not available right now. The charts above still work.'

const input = () => screen.getByRole('textbox', { name: 'Your question' }) as HTMLInputElement
const askButton = () => screen.getByRole('button', { name: 'Ask' }) as HTMLButtonElement

beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(cleanup)

describe('the ask box and its 300 character limit', () => {
  it('has no maxLength, counts up, and never cuts pasted text', () => {
    render(<NearbyForecast dataset={dataset} />)
    expect(input().getAttribute('maxlength')).toBeNull()
    expect(document.getElementById('ask-count')!.textContent).toMatch(/0 \/ 300/)
    const pasted = 'x'.repeat(320)
    fireEvent.change(input(), { target: { value: pasted } })
    expect(input().value).toBe(pasted)
    expect(document.getElementById('ask-count')!.textContent).toContain('320 / 300')
  })

  it('past 300 it disables Ask, does nothing on submit and says to keep it shorter', () => {
    render(<NearbyForecast dataset={dataset} />)
    fireEvent.change(input(), { target: { value: 'x'.repeat(301) } })
    expect(askButton().disabled).toBe(true)
    fireEvent.submit(input().closest('form')!)
    expect(api.analyseQuestion).not.toHaveBeenCalled()
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toBe('Keep the question to 300 characters or fewer.')
    expect(alert.id).not.toBe('ask-count')
    expect(document.getElementById('ask-count')!.textContent).toBe('301 / 300')
  })

  it('exactly 300 is still allowed', () => {
    api.analyseQuestion.mockResolvedValue({
      takeaway: 't',
      table: { columns: ['A'], rows: [] },
      chart: [],
      dataUsed: 'd',
      sample: true,
      source: 'ai'
    })
    render(<NearbyForecast dataset={dataset} />)
    fireEvent.change(input(), { target: { value: 'x'.repeat(300) } })
    expect(askButton().disabled).toBe(false)
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(askButton())
    expect(api.analyseQuestion).toHaveBeenCalledTimes(1)
  })
})

describe('the Try chips', () => {
  it('wrap and stay inside the screen instead of running off it', () => {
    render(<NearbyForecast dataset={dataset} />)
    const chips = screen.getAllByRole('button').filter((b) => /\?$/.test(b.textContent ?? ''))
    expect(chips).toHaveLength(2)
    for (const chip of chips)
      for (const cls of ['whitespace-normal', 'text-left', 'h-auto', 'max-w-full'])
        expect(chip.className.split(/\s+/)).toContain(cls)
  })
})

describe('when the AI is out of reach', () => {
  it('a 503 shows one plain line as an alert, with no retry', async () => {
    api.analyseQuestion.mockRejectedValue(new ApiError('boom', 503))
    render(<NearbyForecast dataset={dataset} />)
    fireEvent.click(screen.getByRole('button', { name: 'Analyse With Mortar AI' }))
    expect((await screen.findByRole('alert')).textContent).toBe(UNAVAILABLE)
    expect(api.analyseQuestion).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /retry|try again/i })).toBeNull()
  })

  it('another error keeps its own message', async () => {
    api.analyseQuestion.mockRejectedValue(new ApiError('Question was refused.', 400))
    render(<NearbyForecast dataset={dataset} />)
    fireEvent.click(screen.getByRole('button', { name: 'Analyse With Mortar AI' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Question was refused.')
  })
})

describe('while an answer is on its way', () => {
  it('Analyse reads Analysing..., and Analyse, Ask and both Try chips are disabled', async () => {
    let finish: (v: unknown) => void = () => {}
    api.analyseQuestion.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    render(<NearbyForecast dataset={dataset} />)
    fireEvent.change(input(), { target: { value: 'How many units?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyse With Mortar AI' }))
    const analysing = await screen.findByRole('button', { name: 'Analysing...' })
    expect((analysing as HTMLButtonElement).disabled).toBe(true)
    expect(askButton().disabled).toBe(true)
    const chips = screen
      .getAllByRole('button')
      .filter((b) => /\?$/.test(b.textContent ?? '') && b.textContent !== 'How many units?')
    expect(chips).toHaveLength(2)
    for (const chip of chips) expect((chip as HTMLButtonElement).disabled).toBe(true)
    await act(async () => {
      finish({
        takeaway: 't',
        table: { columns: ['A'], rows: [] },
        chart: [],
        dataUsed: 'd',
        sample: true,
        source: 'ai'
      })
    })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Analyse With Mortar AI' })).toBeTruthy())
  })
})
