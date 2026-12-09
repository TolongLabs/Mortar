/**
 * #215 DWG upload. The real LibreDWG is not available here, so a fake `dwg2dxf` shell script stands in for it.
 * The server must find it by name on PATH, run it as a separate process under `ulimit -v`, put its temp files in
 * os.tmpdir() (TMPDIR) and remove them, kill it on timeout, and never answer 500. See tests/T7/test-plan.md.
 */
import { describe, expect, test } from 'bun:test'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Database } from '../../db'
import { createApp, type App } from '../app'

const SAMPLES = resolve(import.meta.dir, '../../../docs/cad/samples')
const sample = (f: string) => readFileSync(join(SAMPLES, f), 'utf8')
const MESSAGE = 'Save as DXF from AutoCAD (File > Save As > DXF) and upload that.'

// ---- how this file runs -----------------------------------------------------------------------------------------
// Bun's child processes get the environment bun started with, not later changes to process.env. So a plain
// `bun test` runs only the "parent" test below, which prepares a scratch folder and starts this same file three
// times in child bun processes with PATH and TMPDIR already set (T7_PHASE selects the tests):
//   fake : PATH has a fake `dwg2dxf` first; TMPDIR is an empty scratch folder the server must leave empty
//   nobin: PATH has `sh` and no dwg2dxf at all
//   real : the normal PATH; runs only where LibreDWG's dwg2dxf and dxf2dwg are installed
const PHASE = process.env.T7_PHASE ?? ''
const CTL = process.env.T7_CTL ?? ''
const TMP = process.env.TMPDIR ?? ''
const SCRATCH = process.env.T7_SCRATCH ?? ''
const fake = describe.skipIf(PHASE !== 'fake')
const nobin = describe.skipIf(PHASE !== 'nobin')

const FAKE_DWG2DXF = `#!/bin/sh
# Stand-in for LibreDWG's dwg2dxf, used only by dwgUpload.test.ts (phase fake). @CTL@ is replaced by its control folder.
D='@CTL@'
echo "$$" > "$D/pid"
echo "$*" > "$D/args"
ulimit -v > "$D/ulimit"
echo run >> "$D/calls"
out=''; prev=''; last=''
for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; last="$a"; done
[ -f "$last" ] && cp "$last" "$D/input.copy"
emit() {
  if [ "$out" = "-" ]; then cat "$1"
  elif [ -n "$out" ]; then cp "$1" "$out"
  elif [ "\${last%.dwg}" != "$last" ]; then cp "$1" "\${last%.dwg}.dxf"
  else cp "$1" "$last.dxf"; fi
}
case "$(cat "$D/mode")" in
  ok) emit "$D/ok.dxf" ;;
  delay) sleep 2; emit "$D/ok.dxf" ;;
  busy) sleep 3; emit "$D/ok.dxf" ;;
  fail) echo "dwg2dxf: cannot read this file" >&2; exit 1 ;;
  garbage) printf 'this is not a drawing\\n' > "$D/g"; emit "$D/g" ;;
  big) head -c 10485761 /dev/zero | tr '\\0' ' ' > "$D/b"; emit "$D/b" ;;
  bigfail) head -c 10485761 /dev/zero | tr '\\0' ' ' > "$D/b"; emit "$D/b"; exit 153 ;;
  edge) cp "$D/ok.dxf" "$D/e"; n=$(wc -c < "$D/e"); head -c $((10485760 - n)) /dev/zero | tr '\\0' ' ' >> "$D/e"; emit "$D/e" ;;
  nul) cp "$D/ok.dxf" "$D/n"; printf '\\000' >> "$D/n"; emit "$D/n" ;;
  slow) exec sleep 60 ;;
esac
`

describe.skipIf(PHASE !== '')('dwg upload tests, started in child processes with a prepared PATH', () => {
  test('fake converter, no converter, real converter (when installed)', async () => {
    const base = mkdtempSync(join(process.env.T7_SCRATCH ?? tmpdir(), 't7-'))
    try {
      const [bin, nobinDir, tmp, ctlDir] = ['bin', 'nobin', 'tmp', 'ctl'].map((d) => join(base, d))
      for (const d of [bin, nobinDir, tmp, ctlDir]) mkdirSync(d, { recursive: true })
      const sh = spawnSync('sh', ['-c', 'command -v sh'], { encoding: 'utf8' }).stdout.trim()
      symlinkSync(sh, join(nobinDir, 'sh'))
      writeFileSync(join(bin, 'dwg2dxf'), FAKE_DWG2DXF.split('@CTL@').join(ctlDir))
      chmodSync(join(bin, 'dwg2dxf'), 0o755)
      const real = Bun.which('dwg2dxf') !== null && Bun.which('dxf2dwg') !== null
      const phases: [string, string][] = [
        ['fake', `${bin}:${process.env.PATH}`],
        ['nobin', nobinDir],
        ...(real ? ([['real', process.env.PATH ?? '']] as [string, string][]) : [])
      ]
      for (const [phase, path] of phases) {
        const child = spawnSync(process.execPath, ['test', import.meta.path], {
          cwd: resolve(import.meta.dir, '../..'),
          encoding: 'utf8',
          env: { ...process.env, PATH: path, TMPDIR: tmp, T7_PHASE: phase, T7_CTL: ctlDir, T7_SCRATCH: base }
        })
        expect(child.status, `phase ${phase}:\n${child.stdout}\n${child.stderr}`).toBe(0)
      }
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  }, 120_000)
})

const ctl = (f: string) => join(CTL, f)
const setMode = (mode: string, dxf = 'layout-a.dxf') => {
  for (const f of ['pid', 'args', 'ulimit', 'calls', 'input.copy']) rmSync(ctl(f), { force: true })
  writeFileSync(ctl('mode'), mode)
  writeFileSync(ctl('ok.dxf'), sample(dxf))
}
const calls = () => (existsSync(ctl('calls')) ? readFileSync(ctl('calls'), 'utf8').trim().split('\n').length : 0)
async function tmpEmpty() {
  for (let i = 0; i < 20; i++) {
    if (readdirSync(TMP).length === 0) return true
    await Bun.sleep(100)
  }
  return false
}

// ---- app with a recording layout store ----------------------------------------------------------------------------
type Store = NonNullable<Database['layouts']>
function makeApp() {
  const saved = { plans: [] as { name: string; filename: string; plan: unknown }[], site: [] as unknown[][] }
  const layouts: Store = {
    listPlans: async () => [],
    getPlan: async () => null,
    setPlan: async (name, filename, plan) => void saved.plans.push({ name, filename, plan }),
    getRules: async () => [],
    setRules: async () => {},
    getSiteUnits: async () => [],
    setSiteUnits: async (u) => void saved.site.push(u)
  }
  const app: App = createApp({
    db: { ping: async () => {}, sessionSecret: async () => 'test-session-secret', layouts } as unknown as Database,
    jev: {} as never,
    jevAvailable: false
  })
  return { app, saved }
}
const cookies = new WeakMap<App, Map<string, string>>()
async function as(app: App, profile: string, path: string, init?: RequestInit) {
  const jar = cookies.get(app) ?? cookies.set(app, new Map()).get(app)!
  let cookie = jar.get(profile)
  if (!cookie) {
    const r = await app.fetch(
      new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId: profile }) })
    )
    cookie = r?.headers.get('set-cookie')?.split(';')[0] ?? ''
    jar.set(profile, cookie)
  }
  const headers = new Headers(init?.headers)
  headers.set('cookie', cookie)
  return (await app.fetch(new Request(`http://test${path}`, { ...init, headers })))!
}
const up = (name: string, body: Uint8Array | string) => {
  const form = new FormData()
  form.set('file', new File([body], name, { type: 'application/octet-stream' }))
  return { method: 'POST', body: form }
}
const dwgBytes = (n = 4096) => {
  const b = new Uint8Array(n)
  b.set(new TextEncoder().encode('AC1018'))
  for (let i = 6; i < n; i++) b[i] = (i * 31) & 255
  return b
}
const errorOf = async (r: Response) => ((await r.json()) as { error: string }).error
const PLAN = '/api/layouts/A/plan'

// ---- tests ----------------------------------------------------------------------------------------------------------
fake('harness self-check', () => {
  test('os.tmpdir() follows TMPDIR at call time, so the temp-file checks mean something', () => {
    expect(tmpdir()).toBe(TMP)
  })
})

fake('a DWG that converts', () => {
  test('floor plan: same rooms and warnings as uploading the DXF itself', async () => {
    setMode('ok')
    const a = makeApp()
    const viaDwg = await as(a.app, 'manager', PLAN, up('layout-a.dwg', dwgBytes()))
    expect(viaDwg.status).toBe(200)
    expect(calls()).toBe(1)
    const b = makeApp()
    const viaDxf = await as(b.app, 'manager', PLAN, up('layout-a.dxf', sample('layout-a.dxf')))
    expect(viaDxf.status).toBe(200)
    expect(await viaDwg.json()).toEqual(await viaDxf.json())
    expect(a.saved.plans).toHaveLength(1)
    expect(a.saved.plans[0]!.plan).toEqual(b.saved.plans[0]!.plan)
    expect(await tmpEmpty()).toBe(true)
  })

  test('site plan: same units as uploading the DXF itself', async () => {
    setMode('ok', 'site-plan.dxf')
    const a = makeApp()
    const viaDwg = await as(a.app, 'manager', '/api/layouts/site-plan', up('site.dwg', dwgBytes()))
    expect(viaDwg.status).toBe(200)
    const b = makeApp()
    const viaDxf = await as(b.app, 'manager', '/api/layouts/site-plan', up('site.dxf', sample('site-plan.dxf')))
    expect(await viaDwg.json()).toEqual(await viaDxf.json())
    expect(a.saved.site).toEqual(b.saved.site)
    expect(a.saved.site[0]!.length).toBeGreaterThan(0)
  })

  test('the extension is read without regard to case', async () => {
    setMode('ok')
    const r = await as(makeApp().app, 'manager', PLAN, up('PLAN.DWG', dwgBytes()))
    expect(r.status).toBe(200)
  })

  test('the converter gets the uploaded bytes, runs under 256 MB of memory, as another process', async () => {
    setMode('ok')
    const bytes = dwgBytes(6000)
    await as(makeApp().app, 'manager', PLAN, up('x.dwg', bytes))
    expect(new Uint8Array(readFileSync(ctl('input.copy')))).toEqual(bytes)
    const limit = readFileSync(ctl('ulimit'), 'utf8').trim()
    expect(limit, 'ulimit -v inside the converter').toMatch(/^\d+$/)
    expect(Number(limit)).toBeLessThanOrEqual(262144) // kB: 256 MB
    expect(Number(limit)).toBeGreaterThan(0)
    expect(Number(readFileSync(ctl('pid'), 'utf8'))).not.toBe(process.pid)
  })

  test('a slow but in-time conversion is not cut short', async () => {
    setMode('delay')
    const r = await as(makeApp().app, 'manager', PLAN, up('x.dwg', dwgBytes()))
    expect(r.status).toBe(200)
  })

  test('a DXF upload never starts the converter', async () => {
    setMode('ok')
    const r = await as(makeApp().app, 'manager', PLAN, up('x.dxf', sample('layout-a.dxf')))
    expect(r.status).toBe(200)
    expect(calls()).toBe(0)
  })
})

fake('a DWG that cannot be used: the Save As DXF message, never a 500', () => {
  test('the converter exits with an error', async () => {
    setMode('fail')
    const { app, saved } = makeApp()
    const r = await as(app, 'manager', PLAN, up('x.dwg', dwgBytes()))
    expect(r.status).toBe(415)
    expect(await errorOf(r)).toBe(MESSAGE)
    expect(saved.plans).toHaveLength(0)
    expect(await tmpEmpty()).toBe(true)
  })

  test('the converter answers with something that is not a drawing', async () => {
    setMode('garbage')
    const { app, saved } = makeApp()
    const r = await as(app, 'manager', PLAN, up('x.dwg', dwgBytes()))
    expect(r.status).toBe(415)
    expect(typeof (await errorOf(r))).toBe('string')
    expect(saved.plans).toHaveLength(0)
    expect(await tmpEmpty()).toBe(true)
  })

  test('the converter writes more than 10 MB: 400 too large, not read in', async () => {
    setMode('big')
    const { app, saved } = makeApp()
    const r = await as(app, 'manager', PLAN, up('x.dwg', dwgBytes()))
    expect(r.status).toBe(400)
    expect(await errorOf(r)).toContain('too large')
    expect(saved.plans).toHaveLength(0)
    expect(await tmpEmpty()).toBe(true)
  })

  test('oversize output wins over a failing exit code of 128 or more (cut off by the file-size limit)', async () => {
    setMode('bigfail')
    const r = await as(makeApp().app, 'manager', PLAN, up('x.dwg', dwgBytes()))
    expect(r.status).toBe(400)
    expect(await errorOf(r)).toContain('too large')
    expect(await tmpEmpty()).toBe(true)
  })

  test('output of exactly 10 MB is read', async () => {
    setMode('edge')
    const r = await as(makeApp().app, 'manager', PLAN, up('x.dwg', dwgBytes()))
    expect(r.status).toBe(200)
  })

  test('output with a NUL byte answers the Save As DXF message', async () => {
    setMode('nul')
    const r = await as(makeApp().app, 'manager', PLAN, up('x.dwg', dwgBytes()))
    expect(r.status).toBe(415)
    expect(await errorOf(r)).toBe(MESSAGE)
  })

  test('the converter runs past the 20 s limit: 415, process killed, temp files gone', async () => {
    setMode('slow')
    const started = Date.now()
    const { app, saved } = makeApp()
    const r = await as(app, 'manager', PLAN, up('x.dwg', dwgBytes()))
    const took = Date.now() - started
    expect(r.status).toBe(415)
    expect(await errorOf(r)).toBe(MESSAGE)
    expect(took).toBeGreaterThan(15_000)
    expect(took).toBeLessThan(30_000)
    expect(saved.plans).toHaveLength(0)
    const pid = Number(readFileSync(ctl('pid'), 'utf8'))
    let alive = true
    for (let i = 0; i < 30 && alive; i++) {
      try {
        process.kill(pid, 0)
        await Bun.sleep(100)
      } catch {
        alive = false
      }
    }
    expect(alive, `process ${pid} still running after the answer`).toBe(false)
    expect(await tmpEmpty()).toBe(true)
  }, 45_000)

  test('a multi-megabyte DWG that cannot be read answers 415, and the next upload still works', async () => {
    setMode('fail')
    const { app } = makeApp()
    const r = await as(app, 'manager', PLAN, up('big.dwg', dwgBytes(9 * 1024 * 1024)))
    expect(r.status).toBe(415)
    setMode('ok')
    const again = await as(app, 'manager', PLAN, up('x.dwg', dwgBytes()))
    expect(again.status).toBe(200) // the one-at-a-time lock was released after the failure
  })
})

fake('limits and permissions', () => {
  test('a DWG over 10 MB is refused as too large before the converter runs', async () => {
    setMode('ok')
    const r = await as(makeApp().app, 'manager', PLAN, up('big.dwg', dwgBytes(10 * 1024 * 1024 + 1)))
    expect(r.status).toBe(400)
    expect(await errorOf(r)).toContain('too large')
    expect(calls()).toBe(0)
  })

  test('a DWG of exactly 10 MB is accepted', async () => {
    setMode('ok')
    const r = await as(makeApp().app, 'manager', PLAN, up('big.dwg', dwgBytes(10 * 1024 * 1024)))
    expect(r.status).toBe(200)
  })

  test('only a Manager may upload: others get 403 and the converter never runs', async () => {
    setMode('ok')
    const { app } = makeApp()
    for (const id of ['sales-nurul-aina', 'loan-tan-mei-ling', 'legal-admin']) {
      expect((await as(app, id, PLAN, up('x.dwg', dwgBytes()))).status).toBe(403)
      expect((await as(app, id, '/api/layouts/site-plan', up('x.dwg', dwgBytes()))).status).toBe(403)
    }
    expect(calls()).toBe(0)
  })

  test('a bad layout name is refused before the converter runs', async () => {
    setMode('ok')
    const r = await as(makeApp().app, 'manager', '/api/layouts/%2F..%2Fx/plan', up('x.dwg', dwgBytes()))
    expect(r.status).toBe(400)
    expect(calls()).toBe(0)
  })
})

fake('one conversion at a time', () => {
  test('a second DWG while one converts gets a plain try-again answer at once, not a queue', async () => {
    setMode('busy')
    const { app } = makeApp()
    const first = as(app, 'manager', PLAN, up('a.dwg', dwgBytes()))
    for (let i = 0; i < 50 && calls() === 0; i++) await Bun.sleep(50)
    expect(calls(), 'first conversion should have started').toBe(1)
    let firstDone = false
    void first.then(() => (firstDone = true))
    const second = await as(app, 'manager', PLAN, up('b.dwg', dwgBytes()))
    expect(second.status).toBe(429)
    expect((await errorOf(second)).toLowerCase()).toContain('try again in a moment')
    expect(firstDone, 'the second answer must not wait for the first').toBe(false)
    expect((await first).status).toBe(200)
    expect(calls()).toBe(1)
    setMode('ok')
    expect((await as(app, 'manager', PLAN, up('c.dwg', dwgBytes()))).status).toBe(200) // lock released
  }, 20_000)
})

nobin('a machine without dwg2dxf', () => {
  test('a DWG gets the Save As DXF message, never a 500, and nothing is stored or left in the temp folder', async () => {
    setMode('ok')
    expect(Bun.which('dwg2dxf')).toBeNull()
    const { app, saved } = makeApp()
    const r = await as(app, 'manager', PLAN, up('x.dwg', dwgBytes()))
    expect(r.status).toBe(415)
    expect(await errorOf(r)).toBe(MESSAGE)
    expect(saved.plans).toHaveLength(0)
    expect(await tmpEmpty()).toBe(true)
  })
})

// Phase real: only where LibreDWG's two programs are installed (for example the Docker build stage on CI).
describe.skipIf(PHASE !== 'real')('with the real LibreDWG', () => {
  test('a DWG made from layout-a.dxf by dxf2dwg gives the same rooms as the DXF', async () => {
    expect(Bun.which('dwg2dxf') && Bun.which('dxf2dwg')).toBeTruthy()
    const dir = mkdtempSync(join(SCRATCH, 'real-'))
    writeFileSync(join(dir, 'a.dxf'), sample('layout-a.dxf'))
    const w = spawnSync('dxf2dwg', ['-y', '-o', join(dir, 'a.dwg'), join(dir, 'a.dxf')], {
      encoding: 'utf8',
      env: process.env
    })
    expect(w.status, w.stderr).toBe(0)
    const a = makeApp()
    const viaDwg = await as(a.app, 'manager', PLAN, up('a.dwg', readFileSync(join(dir, 'a.dwg'))))
    expect(viaDwg.status).toBe(200)
    const b = makeApp()
    const viaDxf = await as(b.app, 'manager', PLAN, up('a.dxf', sample('layout-a.dxf')))
    expect(await viaDwg.json()).toEqual(await viaDxf.json())
  })
})
