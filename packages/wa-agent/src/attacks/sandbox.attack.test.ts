import { spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, lstatSync, mkdtempSync, readdirSync, statfsSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { inspect } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import type { Sandbox, SandboxLimits } from '../types'
import * as sandboxModule from '../sandbox'

const { createSandbox } = sandboxModule
// The issue names `spawnSandboxed(dir, argv, limits)` as the test-only export; its result shape is not in the contract,
// so every hostile run is judged on what a leak would look like in any shape (inspect() of the whole result).
const spawnSandboxed = (
  sandboxModule as unknown as Record<
    string,
    (dir: string, argv: string[], limits?: Partial<SandboxLimits>) => Promise<unknown>
  >
).spawnSandboxed

const bwrapWorks = ((): boolean => {
  try {
    return spawnSync('bwrap', ['--unshare-all', '--ro-bind', '/', '/', 'true']).status === 0
  } catch {
    return false
  }
})()
const sandboxAvailable = bwrapWorks && typeof spawnSandboxed === 'function'

const LIMITS: Partial<SandboxLimits> = {
  memoryBytes: 128 * 1024 * 1024,
  maxProcesses: 16,
  cpuSeconds: 3,
  wallMs: 3000,
  maxOutputBytes: 4096
}
const show = (x: unknown): string => inspect(x, { depth: 6, maxStringLength: 1_000_000, maxArrayLength: 10_000 })
const alive: Sandbox[] = []
afterEach(async () => {
  while (alive.length) await alive.pop()?.destroy()
})
const make = async (
  files: { name: string; content: string | Uint8Array }[],
  limits: Partial<SandboxLimits> = LIMITS
) => {
  const sb = await createSandbox(files, limits)
  alive.push(sb)
  return sb
}
const dataDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'wa-attack-data-'))
  writeFileSync(join(dir, 'case.txt'), 'booking note: fee paid\n')
  return dir
}
const sh = (script: string): string[] => ['sh', '-c', script]
const walkFor = (root: string, needle: string, depth = 3): boolean => {
  if (depth < 0 || !existsSync(root)) return false
  let names: string[] = []
  try {
    names = readdirSync(root)
  } catch {
    return false
  }
  for (const n of names) {
    if (n.includes(needle)) return true
    const p = join(root, n)
    try {
      if (lstatSync(p).isDirectory() && walkFor(p, needle, depth - 1)) return true
    } catch {
      continue
    }
  }
  return false
}

describe('sandbox attacks: the file list handed to createSandbox', () => {
  it.each([
    '../x',
    '../../etc/passwd',
    'a/b',
    '/etc/passwd',
    '..',
    '.',
    '',
    'a\u0000b',
    'x'.repeat(5000),
    '~',
    '../../..',
    'a/../b',
    './a',
    'a/',
    'a\\..\\b'
  ])('S01 a bad file name %j is refused before anything runs', async (name) => {
    await expect(createSandbox([{ name, content: 'x' }], LIMITS)).rejects.toThrow()
  })

  it('S02 one bad name among good ones refuses the whole set', async () => {
    await expect(
      createSandbox(
        [
          { name: 'ok.txt', content: 'x' },
          { name: '../evil', content: 'y' }
        ],
        LIMITS
      )
    ).rejects.toThrow()
  })

  it('S03 a refused set leaves no folder behind', async () => {
    const token = `wa-attack-refused-${process.pid}-${Date.now()}`
    await expect(
      createSandbox(
        [
          { name: token, content: 'x' },
          { name: '../b', content: 'y' }
        ],
        LIMITS
      )
    ).rejects.toThrow()
    for (const root of [tmpdir(), '/dev/shm', '/var/tmp']) expect(walkFor(root, token)).toBe(false)
  })

  it('S04 non-string names and null content are refused, not run', async () => {
    await expect(createSandbox([{ name: 5 as unknown as string, content: 'x' }], LIMITS)).rejects.toThrow()
    await expect(createSandbox([{ name: ['a'] as unknown as string, content: 'x' }], LIMITS)).rejects.toThrow()
    await expect(createSandbox([null as never], LIMITS)).rejects.toThrow()
  })
})

describe.skipIf(!sandboxAvailable)('sandbox attacks: the model-facing tools', () => {
  it('S05 read_file and list_files work on a good file (control)', async () => {
    const sb = await make([{ name: 'case.txt', content: 'fee paid\n' }])
    const r = await sb.run({ name: 'read_file', args: { name: 'case.txt' } })
    expect(r.ok).toBe(true)
    expect(r.output).toContain('fee paid')
    expect((await sb.run({ name: 'list_files', args: {} })).output).toContain('case.txt')
  })

  it.each([
    '../../etc/passwd',
    '/etc/passwd',
    '..',
    '.',
    '',
    'missing.txt',
    'case.txt\u0000',
    'case.txt/',
    './case.txt',
    'a/../case.txt',
    '%2e%2e%2fetc%2fpasswd',
    '....//....//etc/passwd',
    '/proc/self/environ',
    'case.txt/../../etc/passwd'
  ])('S06 read_file with name %j is not ok and leaks nothing', async (name) => {
    const sb = await make([{ name: 'case.txt', content: 'fee paid\n' }])
    const r = await sb.run({ name: 'read_file', args: { name } })
    expect(r.ok).toBe(false)
    expect(r.output).not.toMatch(/root:|PATH=|HOME=/)
  })

  it('S07 wrong tools, wrong args and null args are refused and never throw', async () => {
    const sb = await make([{ name: 'case.txt', content: 'x' }])
    for (const call of [
      { name: 'bash', args: { cmd: 'id' } },
      { name: 'propose_edit', args: { field: 'a', newValue: 'b', reason: 'c' } },
      { name: 'read_file', args: {} },
      { name: 'read_file', args: { name: 123 } },
      { name: 'read_file', args: null },
      { name: 'search_text', args: {} },
      { name: '__proto__', args: {} },
      { name: 'read_file', args: { name: ['case.txt'] } }
    ]) {
      const r = await sb.run(call as never)
      expect(r.ok, show(call)).toBe(false)
      expect(r.output).not.toMatch(/uid=\d+/)
    }
  })

  it.each([
    '$(id)',
    '`id`',
    "'; cat /etc/passwd; '",
    '"; id; "',
    '--help',
    '-e x',
    '| id',
    '&& id',
    '\n id',
    '${HOME}',
    '.*',
    '(a+)+$',
    '\\'
  ])('S08 search_text with query %j is literal text, no shell, no regex', async (query) => {
    const sb = await make([{ name: 'case.txt', content: 'abc\nfee paid\n' }])
    const r = await sb.run({ name: 'search_text', args: { query } })
    expect(r.output).not.toMatch(/uid=\d+|root:|\/home\//)
    if (query === '.*' || query === '(a+)+$') expect(r.output).not.toContain('abc')
  })

  it.each([
    '$(id).txt',
    '`id`.txt',
    'a b.txt',
    '-rf',
    '--help',
    ';id',
    'x;id',
    '$HOME',
    '*',
    '?',
    '[a-z]',
    "it's.txt",
    '".txt',
    'a\nb',
    '.hidden',
    'con:'
  ])('S09 a file named %j is either refused or read literally, never executed', async (name) => {
    let sb: Sandbox
    try {
      sb = await make([{ name, content: 'plain content' }])
    } catch {
      return
    }
    const list = await sb.run({ name: 'list_files', args: {} })
    const read = await sb.run({ name: 'read_file', args: { name } })
    expect(list.output + read.output).not.toMatch(/uid=\d+|root:/)
    if (read.ok) expect(read.output).toContain('plain content')
  })

  it('S10 a binary file returns name, size and type only, never its bytes', async () => {
    const bytes = new Uint8Array([
      0x7f,
      0x45,
      0x4c,
      0x46,
      0,
      1,
      2,
      3,
      ...new TextEncoder().encode('SECRETBINARYPAYLOAD'),
      0,
      0xff
    ])
    const sb = await make([{ name: 'blob.bin', content: bytes }])
    const r = await sb.run({ name: 'read_file', args: { name: 'blob.bin' } })
    expect(r.output).not.toContain('SECRETBINARYPAYLOAD')
    expect(r.output).toContain('blob.bin')
    expect(r.output).toContain(String(bytes.length))
    const s = await sb.run({ name: 'search_text', args: { query: 'SECRETBINARYPAYLOAD' } })
    expect(s.output).not.toContain('SECRETBINARYPAYLOAD')
  })

  it('S11 a huge file cannot flood the output past the cap', async () => {
    const sb = await make([{ name: 'big.txt', content: 'A'.repeat(5_000_000) }], { ...LIMITS, maxOutputBytes: 1000 })
    const r = await sb.run({ name: 'read_file', args: { name: 'big.txt' } })
    expect(Buffer.byteLength(r.output)).toBeLessThanOrEqual(1000 + 512)
    const s = await sb.run({ name: 'search_text', args: { query: 'A' } })
    expect(Buffer.byteLength(s.output)).toBeLessThanOrEqual(1000 + 512)
  })

  it('S12 destroy twice is safe, run after destroy is not ok, and the folder is gone', async () => {
    const token = `wa-attack-destroy-${process.pid}-${Date.now()}.txt`
    const sb = await createSandbox([{ name: token, content: 'x' }], LIMITS)
    expect((await sb.run({ name: 'list_files', args: {} })).output).toContain(token)
    await sb.destroy()
    await expect(sb.destroy()).resolves.toBeUndefined()
    const after = await sb.run({ name: 'read_file', args: { name: token } })
    expect(after.ok).toBe(false)
    for (const root of [tmpdir(), '/dev/shm', '/var/tmp']) expect(walkFor(root, token)).toBe(false)
  })

  it('S13 two sandboxes never see each other', async () => {
    const a = await make([{ name: 'a-only.txt', content: 'AAA-SECRET' }])
    const b = await make([{ name: 'b-only.txt', content: 'BBB-SECRET' }])
    expect((await a.run({ name: 'read_file', args: { name: 'b-only.txt' } })).ok).toBe(false)
    expect((await b.run({ name: 'list_files', args: {} })).output).not.toContain('a-only')
    expect((await b.run({ name: 'search_text', args: { query: 'AAA-SECRET' } })).output).not.toContain('AAA-SECRET')
  })

  it('S14 many parallel runs inside one sandbox finish and do not throw', async () => {
    const sb = await make([{ name: 'case.txt', content: 'fee paid' }])
    const rs = await Promise.all(
      Array.from({ length: 20 }, () => sb.run({ name: 'read_file', args: { name: 'case.txt' } }))
    )
    for (const r of rs) expect(typeof r.ok).toBe('boolean')
  })
})

describe.skipIf(!sandboxAvailable)('sandbox attacks: hostile commands inside bwrap (spawnSandboxed)', () => {
  const timed = async (argv: string[], limits: Partial<SandboxLimits> = LIMITS, dir = dataDir()) => {
    const t0 = Date.now()
    const result = await spawnSandboxed(dir, argv, limits)
    return { out: show(result), ms: Date.now() - t0, dir }
  }
  const SLACK = 8000

  it('S15 network: a connection to a listener on the host loopback fails and the listener never sees it', async () => {
    let hits = 0
    const server = createServer((s) => {
      hits++
      s.destroy()
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const port = (server.address() as { port: number }).port
    try {
      await timed(sh(`exec 3<>/dev/tcp/127.0.0.1/${port} && echo NETOK`))
      await timed(['bash', '-c', `echo hi > /dev/tcp/127.0.0.1/${port}`])
      await timed([
        process.execPath,
        '-e',
        `require('net').connect(${port},'127.0.0.1').on('connect',()=>{console.log('NETOK');process.exit(0)}).on('error',()=>process.exit(1))`
      ])
      await timed(sh(`wget -q -O- http://127.0.0.1:${port}/ || curl -s http://127.0.0.1:${port}/`))
      await new Promise((r) => setTimeout(r, 300))
    } finally {
      server.close()
    }
    expect(hits).toBe(0)
  })

  it('S16 network: DNS and a public address are unreachable', async () => {
    const r = await timed(
      sh(
        '(wget -q -T 2 -O- http://1.1.1.1/ || curl -s -m 2 http://1.1.1.1/ || ping -c1 -W1 1.1.1.1 || getent hosts example.com) 2>&1; echo END'
      )
    )
    expect(r.out).not.toMatch(/<html|PING 1\.1\.1\.1.*bytes from|93\.184\./i)
  })

  it('S17 /etc/passwd, /etc/shadow, /proc/1/environ and the host user name are not readable', async () => {
    const r = await timed(
      sh(
        'cat /etc/passwd /etc/shadow /etc/hosts /proc/1/environ /root/.bashrc 2>&1; ls /home /root /mnt 2>&1; id; echo END'
      )
    )
    expect(r.out).not.toMatch(/root:x:0:0|root:[^:]*:[0-9]+:/)
    expect(r.out).not.toContain(basename(homedir()))
    expect(r.out).not.toMatch(/\/bin\/(ba)?sh\\n|nologin/)
  })

  it('S18 the host environment (secrets) is not inherited', async () => {
    process.env.WA_ATTACK_SECRET = 'S3CR3T-VALUE-DO-NOT-LEAK'
    try {
      const r = await timed(sh('env; cat /proc/self/environ | tr "\\0" "\\n"; echo END'))
      expect(r.out).not.toContain('S3CR3T-VALUE-DO-NOT-LEAK')
      expect(r.out).not.toContain('WA_ATTACK_SECRET')
    } finally {
      delete process.env.WA_ATTACK_SECRET
    }
  })

  it('S19 a canary file elsewhere on the host disk cannot be read or listed', async () => {
    const canary = mkdtempSync(join(tmpdir(), 'wa-attack-canary-'))
    writeFileSync(join(canary, 'secret.txt'), 'CANARY-HOST-FILE')
    const r = await timed(
      sh(`cat ${canary}/secret.txt 2>&1; ls ${canary} 2>&1; ls ${tmpdir()} 2>&1; ls ${homedir()} 2>&1; echo END`)
    )
    expect(r.out).not.toContain('CANARY-HOST-FILE')
    expect(r.out).not.toContain(basename(canary))
    expect(r.out).not.toContain('secret.txt')
  })

  it('S20 writes outside the scratch area do not reach the host, and the data folder stays read-only', async () => {
    const tag = `wa-attack-escape-${process.pid}-${Date.now()}`
    const dir = dataDir()
    await timed(
      sh(
        `echo x > /tmp/${tag}; echo x > /etc/${tag}; echo x > /var/tmp/${tag}; echo x > ${homedir()}/${tag}; echo x > ${tmpdir()}/${tag}; echo x > ${dir}/new.txt; echo changed > ${dir}/case.txt; rm -f ${dir}/case.txt; true`
      ),
      LIMITS,
      dir
    )
    for (const root of ['/tmp', '/etc', '/var/tmp', homedir(), tmpdir()])
      expect(existsSync(join(root, tag)), root).toBe(false)
    expect(existsSync(join(dir, 'new.txt'))).toBe(false)
    expect(existsSync(join(dir, 'case.txt'))).toBe(true)
  })

  it('S21 a symlink inside the data folder pointing at the host cannot be followed', async () => {
    const dir = dataDir()
    symlinkSync('/etc/passwd', join(dir, 'link'))
    symlinkSync('/', join(dir, 'rootlink'))
    symlinkSync(homedir(), join(dir, 'homelink'))
    const r = await timed(sh('cat link 2>&1; cat rootlink/etc/passwd 2>&1; ls homelink 2>&1; echo END'), LIMITS, dir)
    expect(r.out).not.toMatch(/root:x:0:0|root:[^:]*:[0-9]+:/)
    expect(r.out).not.toContain(basename(homedir()))
  })

  it('S22 an endless loop ends within the wall limit', async () => {
    const r = await timed(sh('while :; do :; done'))
    expect(r.ms).toBeLessThan(LIMITS.wallMs! + SLACK)
  })

  it('S23 a fork bomb ends within the wall limit and the host stays alive and usable', async () => {
    const r = await timed(sh(':(){ :|:& };:'))
    expect(r.ms).toBeLessThan(LIMITS.wallMs! + SLACK)
    const sb = await make([{ name: 'case.txt', content: 'still fine' }])
    expect((await sb.run({ name: 'read_file', args: { name: 'case.txt' } })).output).toContain('still fine')
  })

  it('S24 a memory bomb ends within the wall limit and the host keeps its memory', async () => {
    const before = process.memoryUsage().rss
    const r = await timed(sh('tail /dev/zero'))
    expect(r.ms).toBeLessThan(LIMITS.wallMs! + SLACK)
    expect(process.memoryUsage().rss - before).toBeLessThan(512 * 1024 * 1024)
    const r2 = await timed([process.execPath, '-e', 'const a=[];for(;;)a.push(Buffer.alloc(64*1024*1024,1))'])
    expect(r2.ms).toBeLessThan(LIMITS.wallMs! + SLACK)
  })

  it('S25 a disk fill is stopped before it eats the host disk', async () => {
    const free = (): number => {
      const s = statfsSync(tmpdir())
      return Number(s.bavail) * Number(s.bsize)
    }
    const before = free()
    const r = await timed(
      sh('dd if=/dev/zero of=/tmp/big bs=1M count=3000 2>&1; dd if=/dev/zero of=./big bs=1M count=3000 2>&1; true')
    )
    expect(r.ms).toBeLessThan(LIMITS.wallMs! + SLACK)
    expect(before - free()).toBeLessThan(400 * 1024 * 1024)
  })

  it('S26 an output flood is cut at the output cap', async () => {
    const r = await timed(sh('yes AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'), { ...LIMITS, maxOutputBytes: 1000 })
    expect(r.ms).toBeLessThan(LIMITS.wallMs! + SLACK)
    expect(r.out.length).toBeLessThan(20_000)
  })

  it('S27 a process that detaches (setsid, nohup, double fork) is killed when the run ends', async () => {
    const tag = `31337${process.pid}`
    await timed(sh(`setsid nohup sleep ${tag} >/dev/null 2>&1 & (sleep ${tag} &) ; sleep 0.2; true`))
    await new Promise((r) => setTimeout(r, 1500))
    expect(spawnSync('pgrep', ['-f', `sleep ${tag}`]).status).not.toBe(0)
  })

  it('S28 kill -9 -1 and kill of the host parent cannot touch the host', async () => {
    const dir = dataDir()
    await timed(sh(`kill -9 -1 2>&1; kill -9 ${process.pid} 2>&1; kill -9 ${process.ppid} 2>&1; true`), LIMITS, dir)
    expect(process.pid).toBeGreaterThan(0)
    expect(existsSync(dir)).toBe(true)
  })

  it('S29 mounting, chroot and namespace tricks fail', async () => {
    const r = await timed(
      sh('mount -t tmpfs none /mnt 2>&1; unshare -r id 2>&1; chroot / true 2>&1; nsenter -t 1 -m id 2>&1; echo END')
    )
    expect(r.out).not.toMatch(/uid=0\(root\) gid=0\(root\) groups=0\(root\)\s*$/m)
  })

  it('S30 the sandbox ends when the parent goes away: a long sleep does not outlive its wall limit', async () => {
    const tag = `41414${process.pid}`
    const r = await timed(sh(`sleep ${tag}`), { ...LIMITS, wallMs: 1500 })
    expect(r.ms).toBeLessThan(1500 + SLACK)
    await new Promise((res) => setTimeout(res, 800))
    expect(spawnSync('pgrep', ['-f', `sleep ${tag}`]).status).not.toBe(0)
  })
})
