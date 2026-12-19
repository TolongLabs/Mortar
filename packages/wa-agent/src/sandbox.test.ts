import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { handle } from './sandboxRunner'
import { createSandbox, DEFAULT_LIMITS, sandboxAvailable, spawnSandboxed } from './sandbox'
import type { SandboxLimits } from './types'

const SKIP_NOTE = 'bwrap or systemd-run is not installed, so the live sandbox tests are skipped'

describe('createSandbox input checks', () => {
  it.each([
    'a/b',
    '..',
    'a..b',
    'a\\b',
    '',
    'x\0y',
    'n'.repeat(121),
    '.',
    '~',
    '-x',
    '.hidden',
    ' a',
    'a b',
    'a\n',
    'é.txt'
  ])('refuses the name %j before anything runs', async (name) => {
    await expect(createSandbox([{ name, content: 'x' }])).rejects.toThrow()
  })

  it('refuses a duplicate name', async () => {
    await expect(
      createSandbox([
        { name: 'a.txt', content: '1' },
        { name: 'a.txt', content: '2' }
      ])
    ).rejects.toThrow()
  })

  it('refuses to run when bwrap is missing, with no unsandboxed fallback', async () => {
    await expect(createSandbox([], {}, { bwrap: '/nonexistent/bwrap' })).rejects.toThrow(/bwrap/)
  })

  it('refuses to run when prlimit is missing', async () => {
    await expect(createSandbox([], {}, { prlimit: '/nonexistent/prlimit' })).rejects.toThrow(/prlimit/)
  })

  it('refuses to run when systemd-run is missing', async () => {
    await expect(createSandbox([], {}, { systemdRun: '/nonexistent/systemd-run' })).rejects.toThrow(/systemd-run/)
  })
})

describe('runner tools (no sandbox needed)', () => {
  let dir = ''
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'wa-runner-test-'))
    const { writeFileSync } = await import('node:fs')
    writeFileSync(join(dir, 'a.txt'), 'Hello SAMPLE BUYER\nsecond line')
    writeFileSync(join(dir, 'b.bin'), Buffer.from([0x25, 0x50, 0x44, 0x46, 0, 1]))
    writeFileSync(join(dir, 'bad.txt'), Buffer.from([0xc3, 0x28]))
    writeFileSync(join(dir, 'big.txt'), 'x'.repeat(5000))
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const call = (name: string, args: Record<string, unknown>, max = 65536) =>
    handle(JSON.stringify({ name, args }), dir, max)

  it('lists files with sizes', () => {
    const r = call('list_files', {})
    expect(r.ok).toBe(true)
    expect(r.output).toContain('a.txt\t30 bytes')
  })

  it('reads a text file', () => {
    expect(call('read_file', { name: 'a.txt' })).toEqual({ ok: true, output: 'Hello SAMPLE BUYER\nsecond line' })
  })

  it('shows only name, size and type for a NUL file and for invalid UTF-8', () => {
    const nul = call('read_file', { name: 'b.bin' })
    expect(nul.output).toBe('name: b.bin\nsize: 6 bytes\ntype: pdf (content not shown)')
    const bad = call('read_file', { name: 'bad.txt' })
    expect(bad.output).toContain('size: 2 bytes')
    expect(bad.output).toBe('name: bad.txt\nsize: 2 bytes\ntype: binary (content not shown)')
  })

  it.each([
    '../a.txt',
    'a/b',
    'a\\b',
    'a..b',
    'x\0',
    'missing.txt',
    'n'.repeat(121),
    '.',
    5,
    '~',
    '-x',
    '.hidden',
    'a b'
  ])('rejects the file name %j', (name) => {
    expect(call('read_file', { name }).ok).toBe(false)
  })

  it('searches text case-insensitively and skips binary files', () => {
    expect(call('search_text', { query: 'sample buyer' }).output).toBe('a.txt:1: Hello SAMPLE BUYER')
    expect(call('search_text', { query: 'zzz' })).toEqual({ ok: true, output: 'No matches.' })
    expect(call('search_text', { query: '' }).ok).toBe(false)
    expect(call('search_text', { query: 7 }).ok).toBe(false)
  })

  it('cuts output at the cap', () => {
    const r = call('read_file', { name: 'big.txt' }, 100)
    expect(Buffer.byteLength(r.output)).toBeLessThanOrEqual(100)
    expect(r.output).toContain('[truncated]')
  })

  it('never throws on bad input or unknown tools', () => {
    expect(handle('not json', dir, 100).ok).toBe(false)
    expect(handle('null', dir, 100).ok).toBe(false)
    expect(call('run_shell', { cmd: 'id' }).ok).toBe(false)
    expect(call('read_file', {}).ok).toBe(false)
  })
})

describe.skipIf(!sandboxAvailable)(`live sandbox (${SKIP_NOTE})`, () => {
  const fast: SandboxLimits = { ...DEFAULT_LIMITS, wallMs: 3000 }
  let dir = ''
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'wa-bomb-'))
  })
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
  })
  const scopes = () =>
    execFileSync('systemctl', ['--user', 'list-units', '--all', '--plain', '--no-legend', 'wa-sbx-*'], {
      encoding: 'utf8'
    }).trim()
  const bomb = async (code: string, limits = fast) => {
    const t = Date.now()
    const r = await spawnSandboxed(dir, ['-e', code], limits)
    return { r, ms: Date.now() - t }
  }

  it('answers the three tools through the real sandbox, then destroys itself twice', async () => {
    const sb = await createSandbox([
      { name: 'a.txt', content: 'Hello SAMPLE BUYER' },
      { name: 'b.bin', content: new Uint8Array([0, 1, 2]) }
    ])
    expect((await sb.run({ name: 'list_files', args: {} })).output).toContain('a.txt')
    expect(await sb.run({ name: 'read_file', args: { name: 'a.txt' } })).toEqual({
      ok: true,
      output: 'Hello SAMPLE BUYER'
    })
    expect((await sb.run({ name: 'read_file', args: { name: 'b.bin' } })).output).toContain('size: 3 bytes')
    expect((await sb.run({ name: 'search_text', args: { query: 'buyer' } })).output).toContain('a.txt:1')
    expect((await sb.run({ name: 'read_file', args: { name: '../etc/passwd' } })).ok).toBe(false)
    expect((await sb.run({ name: 'bash', args: {} })).ok).toBe(false)
    await sb.destroy()
    await sb.destroy()
    expect((await sb.run({ name: 'list_files', args: {} })).ok).toBe(false)
  })

  it('ends an endless loop inside the wall limit', async () => {
    const { r, ms } = await bomb('while(true){}')
    expect(r.ok).toBe(false)
    expect(ms).toBeLessThan(fast.wallMs + 3000)
  })

  it('ends a memory hog', async () => {
    const { r, ms } = await bomb(
      'const a=[];for(let i=0;i<20;i++){a.push(Buffer.alloc(32*1024*1024,1))};console.log("SURVIVED")'
    )
    expect(r.ok).toBe(false)
    expect(r.stdout).not.toContain('SURVIVED')
    expect(ms).toBeLessThan(fast.wallMs + 3000)
  })

  it('ends a fork bomb: the task cap stops the spawns', async () => {
    const { r, ms } = await bomb(
      'const {spawn}=require("child_process");const cs=[];for(let i=0;i<200;i++){try{cs.push(spawn(process.execPath,["-e","setInterval(()=>{},1000)"]))}catch(e){console.log(String(e).length)}};await new Promise(r=>setTimeout(r,1000));const n=cs.filter(c=>c.pid&&c.exitCode===null).length;console.log("ALIVE "+n);process.exit(n<200?1:0)'
    )
    expect(r.ok).toBe(false)
    expect(ms).toBeLessThan(fast.wallMs + 3000)
    const n = Number(/ALIVE (\d+)/.exec(r.stdout)?.[1] ?? 0)
    expect(n).toBeGreaterThan(0)
    expect(n).toBeLessThan(DEFAULT_LIMITS.maxProcesses)
  })

  it('cannot fill the disk past the /tmp cap', async () => {
    const { r } = await bomb('require("fs").writeFileSync("/tmp/f",Buffer.alloc(64*1024*1024,1));console.log("WROTE")')
    expect(r.ok).toBe(false)
    expect(r.stdout).not.toContain('WROTE')
  })

  it('has no network', async () => {
    const { r } = await bomb(
      'const x=await Promise.any([fetch("https://example.com"),fetch("http://1.1.1.1",{redirect:"manual"})]);console.log("GOT",x.status)'
    )
    expect(r.ok).toBe(false)
    expect(r.stdout).not.toContain('GOT')
  })

  it('cannot read /etc/passwd or the host home folder', async () => {
    const { r } = await bomb(
      `const fs=require("fs");let out="";for(const p of ["/etc/passwd",${JSON.stringify(homedir())}]){try{fs.readdirSync(p);out+="LEAK-DIR ";}catch(e){out+=""};try{fs.readFileSync(p);out+="LEAK-FILE "}catch(e){out+=""}};console.log("DONE "+out)`
    )
    expect(r.stdout).toContain('DONE')
    expect(r.stdout).not.toContain('LEAK')
  })

  it('cannot write to the data folder', async () => {
    const { r } = await bomb(
      'try{require("fs").writeFileSync("/data/x","1");console.log("WROTE")}catch{console.log("DENIED")}'
    )
    expect(r.stdout).toContain('DENIED')
  })

  it('leaves no scope behind and the test process keeps running', async () => {
    await bomb('while(true){}')
    expect(scopes()).toBe('')
  })

  it('destroy stops a scope that is still running', async () => {
    const sb = await createSandbox([{ name: 'a.txt', content: 'x' }], { wallMs: 60000, cpuSeconds: 60 })
    expect(sb).toBeDefined()
    await sb.destroy()
    expect(scopes()).toBe('')
  })

  it('leaves no wa-sbx folder, runner folder or scope behind after a sandbox and a bomb', async () => {
    const dirs = () =>
      readdirSync(tmpdir()).filter(
        (n) => n.startsWith('wa-sbx-') || (n.startsWith('wa-runner-') && !n.startsWith('wa-runner-cache-'))
      )
    const before = { dirs: dirs(), scopes: scopes() }
    const sb = await createSandbox([{ name: 'a.txt', content: 'x' }])
    await sb.run({ name: 'list_files', args: {} })
    await bomb('while(true){}')
    await sb.destroy()
    expect(dirs()).toEqual(before.dirs)
    expect(scopes()).toBe(before.scopes)
  })

  it('enforces cpuSeconds: a spinning loop dies on CPU time long before the wall limit', async () => {
    const { r, ms } = await bomb('while(true){}', { ...DEFAULT_LIMITS, wallMs: 20000, cpuSeconds: 1 })
    expect(r.ok).toBe(false)
    expect(r.timedOut).toBe(false)
    expect(ms).toBeLessThan(8000)
  })

  it('stops the scope once, not once per chunk, when stdout floods', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'wa-ctl-test-'))
    try {
      const log = join(tmp, 'calls')
      const ctl = join(tmp, 'systemctl')
      writeFileSync(ctl, `#!/bin/sh\necho x >> ${log}\nsleep 0.3\nexec /usr/bin/systemctl "$@"\n`)
      chmodSync(ctl, 0o700)
      const limits = { ...DEFAULT_LIMITS, maxOutputBytes: 1024, wallMs: 8000 }
      const r = await spawnSandboxed(
        dir,
        ['-e', 'const b="x".repeat(65536);for(let i=0;i<2000;i++){process.stdout.write(b)}'],
        limits,
        {
          tools: {
            bwrap: '/usr/bin/bwrap',
            systemdRun: '/usr/bin/systemd-run',
            systemctl: ctl,
            prlimit: '/usr/bin/prlimit'
          }
        }
      )
      expect(r.ok).toBe(false)
      // one stop from the overflow, at most one more when the process is reaped
      expect(readFileSync(log, 'utf8').trim().split('\n').length).toBeLessThanOrEqual(2)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
