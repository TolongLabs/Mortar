/** Bug hunt (#653): claim 12, the practice server answers the update read. Made-up data only. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { practiceProject, practiceSnapshot, STORY_BOOKING } from './practiceCopy'
import { createPracticeServer } from './practiceServer'

describe('claim 12: the Guided Tour practice server and the update read', () => {
  afterEach(() => vi.restoreAllMocks())

  it('answers POST update-assist with no rewrite and no follow-up, and logs nothing', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const project = practiceProject('2026-12-17')
    const serve = createPracticeServer(() => practiceSnapshot(project, 'quiet'))
    const answer = await serve(`/api/bookings/${STORY_BOOKING}/update-assist`, {
      method: 'POST',
      body: JSON.stringify({ note: 'Called the buyer, no answer.' })
    })
    expect(answer).toMatchObject({ rewrite: null, followUp: null, source: 'rules' })
    expect(errors).not.toHaveBeenCalled()
  })
})
