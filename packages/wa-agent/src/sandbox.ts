import { execFile, spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isBareName } from './sandboxRunner'
import { READ_TOOLS } from './types'
import type { Sandbox, SandboxFile, SandboxLimits, ToolCall, ToolResult } from './types'

export const DEFAULT_LIMITS: SandboxLimits = {
  memoryBytes: 256 * 1024 * 1024,
  maxProcesses: 32,
  cpuSeconds: 4,
  wallMs: 5000,
  maxOutputBytes: 64 * 1024
}

const TMP_BYTES = 16 * 1024 * 1024
const CPU_QUOTA = '50%'

export interface SandboxTools {
  bwrap: string
  systemdRun: string
  systemctl: string
  prlimit: string
}

const DEFAULT_TOOLS: SandboxTools = {
  bwrap: '/usr/bin/bwrap',
  systemdRun: '/usr/bin/systemd-run',
  systemctl: '/usr/bin/systemctl',
  prlimit: '/usr/bin/prlimit'
}

export const sandboxAvailable =
  existsSync(DEFAULT_TOOLS.bwrap) && existsSync(DEFAULT_TOOLS.systemdRun) && existsSync(DEFAULT_TOOLS.prlimit)

export interface SpawnResult {
  ok: boolean
  stdout: string
  timedOut: boolean
  exitCode: number | null
}

function findBun(): string {
  if (process.versions.bun) return realpathSync(process.execPath)
  const dirs = [...(process.env.PATH ?? '').split(delimiter), join(homedir(), '.bun', 'bin')]
  for (const d of dirs) {
    const p = join(d, 'bun')
    try {
      accessSync(p, constants.X_OK)
      return realpathSync(p)
    } catch {
      continue
    }
  }
  throw new Error('bun was not found, so the sandbox cannot run')
}

function run(cmd: string, args: string[]): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { env: process.env, timeout: 15000 }, (err, _out, stderr) => {
      const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0
      resolve({ code, stderr })
    })
  })
}

async function stopScope(tools: SandboxTools, unit: string, live: Set<string>): Promise<void> {
  await run(tools.systemctl, ['--user', 'stop', `${unit}.scope`])
  live.delete(unit)
}

let runnerPath: Promise<string> | null = null

/** A private cache folder: ours, not a link, mode 0700, so nobody else can swap the bundle. */
function cacheDir(): string {
  const uid = process.getuid?.() ?? 0
  const dir = join(tmpdir(), `wa-runner-cache-${uid}`)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const st = lstatSync(dir)
  if (!st.isDirectory() || st.uid !== uid || (st.mode & 0o077) !== 0) {
    throw new Error('the sandbox runner cache folder is not private, so the sandbox will not run')
  }
  return dir
}

/** One bundle per runner source and bun version, kept in the private cache so runs never pile up. */
function runnerBundle(bun: string): Promise<string> {
  runnerPath ??= (async () => {
    const srcPath = fileURLToPath(new URL('./sandboxRunner.ts', import.meta.url))
    const key = createHash('sha256')
      .update(readFileSync(srcPath))
      .update(process.versions.bun ?? bun)
      .digest('hex')
      .slice(0, 16)
    const dir = cacheDir()
    const out = join(dir, `${key}.js`)
    if (existsSync(out)) return out
    const tmp = join(dir, `${key}.${randomUUID()}.tmp.js`)
    const r = await run(bun, ['build', srcPath, '--target=bun', '--outfile', tmp])
    if (r.code !== 0) {
      rmSync(tmp, { force: true })
      throw new Error(`the sandbox runner did not bundle: ${r.stderr.slice(0, 300)}`)
    }
    renameSync(tmp, out)
    return out
  })()
  runnerPath.catch(() => {
    runnerPath = null
  })
  return runnerPath
}

/**
 * Runs `bun <bunArgs>` in a sandbox with `dir` read-only at /data.
 * Exported for the bomb tests only; production code goes through createSandbox.
 */
export async function spawnSandboxed(
  dir: string,
  bunArgs: string[],
  limits: SandboxLimits,
  opts: {
    stdin?: string
    tools?: SandboxTools
    mounts?: [string, string][]
    env?: Record<string, string>
    units?: Set<string>
  } = {}
): Promise<SpawnResult> {
  const tools = opts.tools ?? DEFAULT_TOOLS
  const live = opts.units ?? new Set<string>()
  const bun = findBun()
  const unit = `wa-sbx-${randomUUID()}`
  const wallSec = Math.ceil(limits.wallMs / 1000)
  const args = [
    '--user',
    '--scope',
    '--quiet',
    '--collect',
    `--unit=${unit}`,
    '-p',
    `MemoryMax=${limits.memoryBytes}`,
    '-p',
    'MemorySwapMax=0',
    '-p',
    `TasksMax=${limits.maxProcesses}`,
    '-p',
    `CPUQuota=${CPU_QUOTA}`,
    '-p',
    `RuntimeMaxSec=${wallSec + 1}`,
    '--',
    // a scope takes no LimitCPU, so prlimit sets RLIMIT_CPU, which bwrap and its children inherit
    tools.prlimit,
    `--cpu=${limits.cpuSeconds}`,
    '--',
    tools.bwrap,
    '--unshare-all',
    '--die-with-parent',
    '--new-session',
    '--clearenv',
    '--cap-drop',
    'ALL',
    '--proc',
    '/proc',
    '--dev',
    '/dev',
    '--size',
    String(TMP_BYTES),
    '--tmpfs',
    '/tmp',
    '--ro-bind',
    '/usr/lib',
    '/usr/lib',
    '--ro-bind',
    '/usr/lib64',
    '/usr/lib64',
    '--symlink',
    'usr/lib',
    '/lib',
    '--symlink',
    'usr/lib64',
    '/lib64',
    '--ro-bind',
    bun,
    '/opt/bun',
    '--ro-bind',
    dir,
    '/data',
    ...(opts.mounts ?? []).flatMap(([from, to]) => ['--ro-bind', from, to]),
    '--setenv',
    'PATH',
    '/opt',
    '--setenv',
    'HOME',
    '/tmp',
    ...Object.entries(opts.env ?? {}).flatMap(([k, v]) => ['--setenv', k, v]),
    '--chdir',
    '/tmp',
    '/opt/bun',
    ...bunArgs
  ]
  live.add(unit)
  return new Promise((resolve) => {
    const child = spawn(tools.systemdRun, args, { env: process.env, stdio: ['pipe', 'pipe', 'ignore'] })
    const chunks: Buffer[] = []
    let size = 0
    let timedOut = false
    let overflow = false
    const kill = (): void => {
      void stopScope(tools, unit, live).then(() => child.kill('SIGKILL'))
    }
    const timer = setTimeout(() => {
      timedOut = true
      kill()
    }, limits.wallMs)
    child.stdout.on('data', (b: Buffer) => {
      size += b.length
      if (overflow) return
      if (size > limits.maxOutputBytes * 2 + 1024) {
        overflow = true
        kill()
        return
      }
      chunks.push(b)
    })
    child.stdin.on('error', () => undefined)
    child.stdin.end(opts.stdin ?? '')
    const done = (code: number | null): void => {
      clearTimeout(timer)
      const finish = (): void => {
        live.delete(unit)
        resolve({
          ok: code === 0 && !timedOut && !overflow,
          stdout: Buffer.concat(chunks).toString('utf8'),
          timedOut,
          exitCode: code
        })
      }
      // A clean exit has already ended the pid namespace; anything else gets the scope stopped.
      if (code === 0) finish()
      else void stopScope(tools, unit, live).then(finish)
    }
    child.on('error', () => done(null))
    child.on('close', done)
  })
}

export async function createSandbox(
  files: SandboxFile[],
  limits: Partial<SandboxLimits> = {},
  toolPaths: Partial<SandboxTools> = {}
): Promise<Sandbox> {
  const tools: SandboxTools = { ...DEFAULT_TOOLS, ...toolPaths }
  const lim: SandboxLimits = { ...DEFAULT_LIMITS, ...limits }
  if (!existsSync(tools.bwrap) || !existsSync(tools.systemdRun) || !existsSync(tools.prlimit)) {
    throw new Error('The sandbox needs bwrap, systemd-run and prlimit; it will not run without them.')
  }
  const seen = new Set<string>()
  for (const f of files) {
    if (!isBareName(f.name) || seen.has(f.name)) throw new Error('A file name for the sandbox is not allowed.')
    seen.add(f.name)
  }
  const bun = findBun()
  const runner = await runnerBundle(bun)
  const dir = mkdtempSync(join(tmpdir(), 'wa-sbx-'))
  const running = new Set<Promise<unknown>>()
  const units = new Set<string>()
  let destroyed = false
  try {
    for (const f of files) writeFileSync(join(dir, f.name), f.content, { mode: 0o444 })
  } catch (e) {
    rmSync(dir, { recursive: true, force: true })
    throw e
  }
  const bad = (output: string): ToolResult => ({ ok: false, output })

  return {
    async run(call: ToolCall): Promise<ToolResult> {
      try {
        if (destroyed) return bad('The sandbox is closed.')
        if (!(READ_TOOLS as readonly string[]).includes(call.name)) return bad('Unknown tool.')
        const p = spawnSandboxed(dir, ['/opt/runner.js', String(lim.maxOutputBytes)], lim, {
          stdin: JSON.stringify({ name: call.name, args: call.args }),
          tools,
          mounts: [[runner, '/opt/runner.js']],
          env: { WA_SANDBOX_RUNNER: '1' },
          units
        })
        running.add(p)
        const r = await p.finally(() => running.delete(p))
        if (!r.ok) return bad(r.timedOut ? 'The tool took too long.' : 'The tool could not run.')
        const parsed = JSON.parse(r.stdout) as ToolResult
        if (typeof parsed.ok !== 'boolean' || typeof parsed.output !== 'string') return bad('The tool could not run.')
        return { ok: parsed.ok, output: parsed.output.slice(0, lim.maxOutputBytes) }
      } catch {
        return bad('The tool could not run.')
      }
    },
    async destroy(): Promise<void> {
      destroyed = true
      await Promise.allSettled([...units].map((u) => stopScope(tools, u, units)))
      await Promise.allSettled([...running])
      rmSync(dir, { recursive: true, force: true })
    }
  }
}
