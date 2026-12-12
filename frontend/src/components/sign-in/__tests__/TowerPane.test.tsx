import { act, fireEvent, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TOWER_CELLS, type TowerCell } from '@/components/landing/tower/towerCells'
import { PersonaProvider } from '@/lib/persona'
import { SignInPage } from '@/pages/SignInPage'
import { TowerPane } from '../tower3d/TowerPane'

const { load, scene } = vi.hoisted(() => {
  const scene = vi.fn<(props: { onReady: () => void; lit: (cell: TowerCell) => boolean }) => React.ReactElement>(() => (
    <canvas />
  ))
  return { scene, load: vi.fn(() => ({ default: scene })) }
})
vi.mock('@/components/sign-in/tower3d/TowerScene', load)

function motion(reduced = false) {
  const query = Object.assign(new EventTarget(), { matches: reduced })
  vi.stubGlobal('matchMedia', () => query)
  return query
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestIdleCallback', undefined)
  vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(8)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    getExtension: () => null
  } as WebGL2RenderingContext)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

async function settle() {
  await act(() => vi.advanceTimersByTimeAsync(300))
  await act(() => vi.dynamicImportSettled())
}

async function expectPosterOnly() {
  const { container } = render(<TowerPane lit={() => false} />)
  await settle()
  expect(container.querySelectorAll('[data-tower] [data-cell]')).toHaveLength(84)
  expect(load).not.toHaveBeenCalled()
  expect(scene).not.toHaveBeenCalled()
}

it('keeps the poster without media queries', async () => {
  await expectPosterOnly()
})

it('does not probe or import under reduced motion', async () => {
  motion(true)
  await expectPosterOnly()
  expect(HTMLCanvasElement.prototype.getContext).not.toHaveBeenCalled()
})

it('keeps the poster without WebGL 2', async () => {
  motion()
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null)
  await expectPosterOnly()
  expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledWith('webgl2')
})

it('does not load on narrow screens', async () => {
  motion()
  vi.stubGlobal('innerWidth', 899)
  await expectPosterOnly()
})

it.each(['hardwareConcurrency', 'deviceMemory'])('does not load with low %s', async (property) => {
  motion()
  vi.stubGlobal('navigator', { hardwareConcurrency: 8, [property]: 2 })
  await expectPosterOnly()
})

it('cancels idle work if the pane becomes hidden before import', async () => {
  motion()
  const idle = vi.fn(() => 42)
  const cancel = vi.fn()
  vi.stubGlobal('requestIdleCallback', idle)
  vi.stubGlobal('cancelIdleCallback', cancel)
  render(<TowerPane lit={() => false} />)
  expect(idle).toHaveBeenCalledOnce()
  vi.stubGlobal('innerWidth', 899)
  fireEvent.resize(window)
  await settle()
  expect(cancel).toHaveBeenCalledWith(42)
  expect(load).not.toHaveBeenCalled()
})

it('waits for idle, keeps the poster through the first frame and restores it on context loss', async () => {
  motion()
  const { container } = render(<TowerPane lit={() => true} />)
  const poster = container.querySelector('[data-tower]')!
  expect(poster).toBeTruthy()
  expect(load).not.toHaveBeenCalled()
  await settle()
  expect(load).toHaveBeenCalledOnce()
  expect(scene).toHaveBeenCalledOnce()
  const canvas = container.querySelector('canvas')!
  expect(poster.classList.contains('opacity-0')).toBe(false)
  act(() => scene.mock.calls[0][0].onReady())
  expect(poster.classList.contains('opacity-0')).toBe(true)
  fireEvent(canvas, new Event('webglcontextlost'))
  expect(container.querySelector('canvas')).toBeNull()
  expect(container.querySelector('[data-tower]')).toBe(poster)
  expect(poster.classList.contains('opacity-0')).toBe(false)
})

it('keeps the entire aside decorative and unloads the scene when motion is reduced', async () => {
  const query = motion()
  const { container } = render(
    <MemoryRouter>
      <PersonaProvider>
        <SignInPage />
      </PersonaProvider>
    </MemoryRouter>
  )
  await settle()
  const aside = container.querySelector('aside')!
  expect(aside.getAttribute('aria-hidden')).toBe('true')
  expect(aside.querySelector('canvas')).toBeTruthy()
  expect(Array.from(aside.querySelectorAll<HTMLElement>('*')).filter((element) => element.tabIndex >= 0)).toEqual([])
  fireEvent.mouseEnter(container.querySelector('[role=radio][value=manager]')!)
  const preview = scene.mock.lastCall![0].lit
  expect(TOWER_CELLS.filter(preview)).toEqual(TOWER_CELLS.filter(({ state }) => state === 'watch' || state === 'risk'))
  query.matches = true
  act(() => {
    query.dispatchEvent(new Event('change'))
  })
  expect(aside.querySelector('canvas')).toBeNull()
  expect(aside.querySelector('[data-tower]')).toBeTruthy()
})
