/**
 * The open sky and low skyline a new chat opens on, drawn in dots behind the
 * heading: morning in light mode, night in dark. The pointer stirs it like mist,
 * and it takes itself apart when the first question is asked. Decorative:
 * nothing on the page waits for it.
 */
import { useEffect, useRef } from 'react'
import { usePresence, useReducedMotion } from 'framer-motion'
import { useResolvedTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'
import { buildScene, INK_COUNT, PALETTES, SIZES, type Look, type Quiet } from './openingScene'

const ARRIVE_SECONDS = 0.9
const LEAVE_SECONDS = 0.45
/**
 * At rest it draws about 30 times a second, and so it does where a frame costs
 * more than `SLOW_MS`. It is lively for a while after the pointer or a key.
 */
const REST_MS = 30
const LIVELY_MS = 1600
const SLOW_MS = 6
/** The narrowest page with room for towers beside its column. */
const TALL_FROM = 944
const COLUMN = 720
/** How far the hand moves, in cells, for each puff of mist it leaves. */
const PUFF_EVERY = 3

type Rgb = [number, number, number]
const mix = (a: Rgb, b: Rgb, share: number) => a.map((v, i) => Math.round(v + (b[i]! - v) * share)) as Rgb

/** Every ink in every size, plain then warm, on the shell's colour, so a dot on the page is one copied square. */
function drawSprites(look: Look, cell: number) {
  const sheet = document.createElement('canvas')
  sheet.width = cell * SIZES
  sheet.height = cell * INK_COUNT * 2
  const ctx = sheet.getContext('2d', { alpha: false })!
  const styles = getComputedStyle(document.documentElement)
  const token = (name: string): Rgb => {
    const hex = parseInt(styles.getPropertyValue(`--v2-${name}`).trim().slice(1, 7), 16)
    return [hex >> 16, (hex >> 8) & 255, hex & 255]
  }
  const shell = token('shell')
  ctx.fillStyle = `rgb(${shell.join()})`
  ctx.fillRect(0, 0, sheet.width, sheet.height)
  const warm = token(look === 'night' ? 'warning-fg' : 'accent')
  Object.values(PALETTES[look]).forEach(([name, share], ink) => {
    const plain = mix(shell, token(name), share)
    ;[plain, mix(plain, warm, look === 'night' ? 0.5 : 0.55)].forEach((color, tone) => {
      for (let size = 1; size < SIZES; size++) {
        const level = size / (SIZES - 1)
        ctx.fillStyle = `rgb(${mix(shell, color, 0.6 + level * 0.4).join()})`
        ctx.beginPath()
        ctx.arc((size + 0.5) * cell, (ink + tone * INK_COUNT + 0.5) * cell, Math.max(0.5, level * cell * 0.46), 0, 7)
        ctx.fill()
      }
    })
  })
  return { sheet, shell: `rgb(${shell.join()})` }
}

export function OpeningScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const look: Look = useResolvedTheme() === 'dark' ? 'night' : 'day'
  const still = !!useReducedMotion()
  const [present, remove] = usePresence()
  /** Set once the first question is asked: takes the scene off the page when it has gone. */
  const leaving = useRef<(() => void) | null>(null)
  const arrived = useRef(false)
  const wake = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (present) return
    leaving.current = remove
    if (still) {
      const timer = setTimeout(remove, 120)
      return () => clearTimeout(timer)
    }
    if (wake.current) wake.current()
    else remove()
  }, [present, still, remove])

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return
    const box = canvas.parentElement!
    const pane = box.parentElement!
    const texts = [...pane.querySelectorAll('[data-over-scene]')]
    /** Where the pointer is on the page, and where on the grid and when it last left a puff. */
    const mouse = { x: 0, y: 0, on: false }
    const hand = { x: 0, y: 0, at: 0, on: false }
    let scene: ReturnType<typeof buildScene>
    let sprites: ReturnType<typeof drawSprites>
    let drawn = new Uint16Array(0)
    let cell = 0
    let cols = 0
    let size = 0
    let frame = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let last = 0
    let time = 0
    let shown = still || arrived.current ? 1 : 0
    let gone = 0
    let built = ''
    let touched = -Infinity
    let cost = 0
    let seen = true
    let live = true
    let typedAt = 0
    let side = 1

    const paint = () => {
      const { cells } = scene
      ctx.fillStyle = sprites.shell
      for (let i = 0; i < cells.length; i++) {
        const next = cells[i]!
        if (next === drawn[i]) continue
        drawn[i] = next
        const x = (i % cols) * cell
        const y = Math.floor(i / cols) * cell
        // Most dots go in the few frames of leaving, and a plain square is the cheapest thing to draw.
        if (!next) ctx.fillRect(x, y, cell, cell)
        else
          ctx.drawImage(
            sprites.sheet,
            (next % SIZES) * cell,
            Math.floor(next / SIZES) * cell,
            cell,
            cell,
            x,
            y,
            cell,
            cell
          )
      }
    }

    const build = () => {
      const page = box.getBoundingClientRect()
      const { width, height } = page
      if (!width || !height) return
      const tall = width >= TALL_FROM
      const ratio = Math.min(2, devicePixelRatio || 1)
      cell = Math.round((tall ? 6 : 5) * ratio)
      size = cell / ratio
      // An even number, so the picture and the page share a middle.
      cols = Math.ceil(width / size / 2) * 2
      const rows = Math.ceil(height / size)
      const start = page.x + (width - cols * size) / 2
      const quiet = texts.map((text): Quiet => {
        const at = text.getBoundingClientRect()
        return [(at.x - start) / size, (at.y - page.y) / size, at.width / size, at.height / size]
      })
      const now = [width, height, ...quiet].join()
      if (now === built) return
      built = now
      const column = Math.min(COLUMN, width) / size
      const heading = quiet[quiet.length - 1]
      scene = buildScene({
        cols,
        rows,
        right: Math.round((cols + column) / 2),
        ground: tall ? rows : Math.round((heading?.[1] ?? rows * 0.6) - 2),
        tall,
        look,
        quiet
      })
      sprites = drawSprites(look, cell)
      drawn = new Uint16Array(cols * rows)
      canvas.width = cols * cell
      canvas.height = rows * cell
      canvas.style.width = `${cols * size}px`
      ctx.fillStyle = sprites.shell
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      scene.step(time, 0, shown, gone)
      paint()
    }

    /** Leaves puffs along the way the hand came: more and stronger ones for a quick move, none for arriving. */
    const follow = () => {
      const at = canvas.getBoundingClientRect()
      const x = (mouse.x - at.x) / size
      const y = (mouse.y - at.y) / size
      const dx = x - hand.x
      const dy = y - hand.y
      const far = Math.hypot(dx, dy)
      // Short moves add up to a puff.
      if (hand.on && far < PUFF_EVERY) return
      if (hand.on) {
        const speed = Math.min(1, far / Math.min(0.15, time - hand.at) / 200)
        const along = (speed * 26) / far
        const count = Math.min(16, Math.floor(far / PUFF_EVERY))
        for (let n = 1; n <= count; n++) {
          // Every other puff goes to the other side, so the mist parts behind the hand.
          side = -side
          const apart = (side * (5 + speed * 7)) / far
          scene.puff(
            hand.x + (dx * n) / count,
            hand.y + (dy * n) / count,
            dx * along - dy * apart,
            dy * along + dx * apart,
            0.48 + speed * 0.34
          )
        }
      }
      hand.x = x
      hand.y = y
      hand.at = time
      hand.on = true
    }

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if ((now - touched > LIVELY_MS || cost > SLOW_MS) && now - last < REST_MS) return
      const started = performance.now()
      const passed = (now - last) / 1000
      const dt = Math.min(0.05, passed)
      last = now
      time += dt
      if (shown < 1) {
        shown = Math.min(1, shown + dt / ARRIVE_SECONDS)
        arrived.current = shown === 1
      }
      if (leaving.current) gone = Math.min(1, gone + passed / LEAVE_SECONDS)
      if (mouse.on) follow()
      scene.step(time, dt, shown, gone)
      paint()
      cost = performance.now() - started
      if (gone === 1) {
        cancelAnimationFrame(frame)
        leaving.current?.()
      }
    }
    const run = () => {
      cancelAnimationFrame(frame)
      frame = 0
      // The browser may still report on a picture that has left the page.
      if (still || !live) return
      if (!scene || document.hidden || !seen) {
        // Nobody can see it go.
        leaving.current?.()
        return
      }
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }

    /** A ring of puffs that open outwards. */
    const drop = (x: number, y: number, power: number) => {
      if (!frame) return
      const at = canvas.getBoundingClientRect()
      const cx = (x - at.x) / size
      const cy = Math.min((y - at.y) / size, at.height / size)
      for (let a = 0; a < 6.2; a += 0.7) scene.puff(cx, cy, Math.cos(a) * 26, Math.sin(a) * 26, power)
      touched = performance.now()
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      mouse.x = e.clientX
      mouse.y = e.clientY
      mouse.on = true
      touched = performance.now()
    }
    const onLeave = () => {
      mouse.on = hand.on = false
    }
    const onPress = (e: PointerEvent) => drop(e.clientX, e.clientY, 0.5)
    const onType = (e: Event) => {
      const now = performance.now()
      if (!frame || now - typedAt < 260) return
      typedAt = now
      // From both ends of the field, where the picture shows beside it.
      const field = e.target as Element
      const at = (field.closest('form > div') ?? field).getBoundingClientRect()
      drop(at.x, at.y + at.height / 2, 0.3)
      drop(at.right, at.y + at.height / 2, 0.3)
    }

    // The theme's class and the fonts are in place by the next frame, and so is the heading's size.
    const first = requestAnimationFrame(() => {
      build()
      run()
    })
    const resize = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        // The heading goes with the first question, and the picture must not move as it leaves.
        if (leaving.current) return
        build()
        if (!frame) run()
      }, 80)
    })
    for (const measured of [box, ...texts]) resize.observe(measured)
    const view = new IntersectionObserver(([entry]) => {
      seen = entry!.isIntersecting
      run()
    })
    view.observe(box)
    document.addEventListener('visibilitychange', run)
    if (!still) {
      pane.addEventListener('pointermove', onMove)
      pane.addEventListener('pointerleave', onLeave)
      pane.addEventListener('pointerdown', onPress)
      pane.addEventListener('input', onType)
      wake.current = run
    }
    return () => {
      live = false
      cancelAnimationFrame(first)
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      resize.disconnect()
      view.disconnect()
      document.removeEventListener('visibilitychange', run)
      pane.removeEventListener('pointermove', onMove)
      pane.removeEventListener('pointerleave', onLeave)
      pane.removeEventListener('pointerdown', onPress)
      pane.removeEventListener('input', onType)
      wake.current = null
    }
  }, [look, still])

  return (
    <div
      aria-hidden="true"
      data-opening-scene=""
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 -z-10 flex h-[200px] justify-center overflow-hidden @min-[944px]:h-full',
        still && 'transition-opacity duration-[var(--motion-fast)]',
        still && !present && 'opacity-0'
      )}
    >
      <canvas ref={canvasRef} width={0} height={0} className="block shrink-0 self-start" />
    </div>
  )
}
