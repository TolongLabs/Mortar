import { beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'mortar.whatWorks'

/** A fresh copy of the store, as a page load makes it. */
async function open() {
  vi.resetModules()
  return import('../whatWorks')
}

beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('the What Works store', () => {
  it('keeps a step after Sample 2, none after Sample 1, and the last run wins', async () => {
    const store = await open()
    expect(store.keptStep()).toBeNull()
    store.runSample(2, 1)
    expect(store.keptStep()).toBe('compare_nearby')
    store.runSample(1, 1)
    expect(store.keptStep()).toBeNull()
  })

  it('brings the kept step back on the next page load, without saving the result itself', async () => {
    ;(await open()).runSample(2, 1)
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ sample: 2, run: 1, before: null })
    expect((await open()).keptStep()).toBe('compare_nearby')
  })

  it('clears the result on Undo', async () => {
    const store = await open()
    store.runSample(2, 1)
    store.undoWhatWorks()
    expect(store.keptStep()).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it.each(['{', '[]', '{"sample":3,"run":1}', '{"sample":2,"run":0}', '{"sample":2,"run":"1"}'])(
    'ignores a saved value it cannot use: %s',
    async (saved) => {
      localStorage.setItem(KEY, saved)
      expect((await open()).keptStep()).toBeNull()
    }
  )

  it('still runs when the browser refuses storage', async () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('refused')
      })
    }
    const store = await open()
    store.runSample(2, 1)
    expect(store.keptStep()).toBe('compare_nearby')
    store.undoWhatWorks()
    expect(store.keptStep()).toBeNull()
  })
})
