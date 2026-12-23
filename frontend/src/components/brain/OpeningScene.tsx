/**
 * The skyline a new chat opens on, drawn in dots behind the heading: morning in
 * light mode, night in dark. It answers the pointer and typing, and takes itself
 * apart when the first question is asked. Decorative: nothing on the page waits
 * for it.
 */
import { useEffect, useRef } from 'react'
import { usePresence, useReducedMotion } from 'framer-motion'
import { parseUnitCode } from '@mortar/core'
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
    ;[plain, mix(plain, warm, look === 'night' ? 0.6 : 0.4)].forEach((color, tone) => {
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

export function OpeningScene({ unit }: { /** A booking's unit, whose window stays lit. */ unit?: string }) {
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
    const pointer = { x: 0, y: 0, power: 0 }
    let mouse: { x: number; y: number } | null = null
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
    let typedAt = 0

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
      const home = unit ? parseUnitCode(unit) : null
      scene = buildScene({
        cols,
        rows,
        left: Math.round((cols - column) / 2),
        right: Math.round((cols + column) / 2),
        ground: tall ? Math.round(rows * 0.87) : Math.round((heading?.[1] ?? rows * 0.6) - 3),
        tall,
        look,
        quiet,
        home: home ?? undefined
      })
      sprites = drawSprites(look, cell)
      drawn = new Uint16Array(cols * rows)
      canvas.width = cols * cell
      canvas.height = rows * cell
      canvas.style.width = `${cols * size}px`
      ctx.fillStyle = sprites.shell
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      scene.step(time, 0, pointer, shown, gone)
      paint()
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
      if (mouse) {
        const at = canvas.getBoundingClientRect()
        pointer.x = (mouse.x - at.x) / size
        pointer.y = (mouse.y - at.y) / size
      }
      pointer.power += ((mouse ? 1 : 0) - pointer.power) * Math.min(1, dt * 8)
      scene.step(time, dt, pointer, shown, gone)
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
      if (still) return
      if (!scene || document.hidden || !seen) {
        // Nobody can see it go.
        leaving.current?.()
        return
      }
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }

    const pulseFrom = (x: number, y: number, power: number) => {
      if (!scene) return
      const at = canvas.getBoundingClientRect()
      scene.pulse((x - at.x) / size, (y - at.y) / size, power)
      touched = performance.now()
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      mouse = { x: e.clientX, y: e.clientY }
      touched = performance.now()
    }
    const onLeave = () => {
      mouse = null
      touched = performance.now()
    }
    const onPress = (e: PointerEvent) => pulseFrom(e.clientX, e.clientY, 0.8)
    const onType = (e: Event) => {
      const now = performance.now()
      if (now - typedAt < 260) return
      typedAt = now
      const at = (e.target as Element).getBoundingClientRect()
      pulseFrom(at.x + at.width / 2, at.y + at.height / 2, 0.55)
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
  }, [look, still, unit])

  return (
    <div
      aria-hidden="true"
      data-opening-scene=""
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 -z-10 flex h-[340px] justify-center overflow-hidden @min-[944px]:h-full',
        still && 'transition-opacity duration-[var(--motion-fast)]',
        still && !present && 'opacity-0'
      )}
    >
      <canvas ref={canvasRef} width={0} height={0} className="block shrink-0 self-start" />
    </div>
  )
}
