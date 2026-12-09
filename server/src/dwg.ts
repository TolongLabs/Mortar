import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** A `dwg2dxf` run is cut off after this long. */
export const DWG_TIMEOUT_MS = 20_000
/** The DXF a conversion may produce; a bigger one is never read into the server. */
export const MAX_DXF_OUTPUT_BYTES = 25 * 1024 * 1024
/** Virtual memory for one `dwg2dxf`, in kB (`ulimit -v`). */
const MEMORY_LIMIT_KB = 256 * 1024
/** LibreDWG exit codes from 128 up are critical errors; lower ones are warnings with usable output. */
const CRITICAL_EXIT = 128

export type DwgFailure = 'failed' | 'timeout' | 'too-large' | 'busy'

export class DwgError extends Error {
  constructor(readonly kind: DwgFailure) {
    super(`DWG conversion ${kind}`)
  }
}

let converting = false

/**
 * Converts DWG bytes to DXF text with LibreDWG's `dwg2dxf` (found on PATH), one conversion at a time.
 * The tool is a separate process with no secrets in its environment, a memory limit and a time limit, working
 * on files with generated names in a private temp folder that is always removed. Throws `DwgError`.
 */
export async function convertDwg(bytes: Uint8Array): Promise<string> {
  if (converting) throw new DwgError('busy')
  converting = true
  let dir: string | undefined
  try {
    dir = await mkdtemp(join(tmpdir(), 'dwg-'))
    const input = join(dir, 'in.dwg')
    const output = join(dir, 'out.dxf')
    await writeFile(input, bytes)
    let proc: ReturnType<typeof Bun.spawn>
    try {
      // paths travel as arguments ($1, $2), never inside the command text; -f caps the file at 32 MB (512 B blocks)
      proc = Bun.spawn(
        [
          'sh',
          '-c',
          `ulimit -v ${MEMORY_LIMIT_KB}; ulimit -f 65536; exec dwg2dxf -y -o "$1" "$2"`,
          'sh',
          output,
          input
        ],
        { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore', env: { PATH: process.env.PATH ?? '', TMPDIR: tmpdir() } }
      )
    } catch {
      throw new DwgError('failed') // no sh
    }
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      proc.kill(9)
    }, DWG_TIMEOUT_MS)
    let code: number
    try {
      code = await proc.exited
    } finally {
      clearTimeout(timer)
    }
    if (timedOut) throw new DwgError('timeout')
    if (code >= CRITICAL_EXIT) throw new DwgError('failed')
    const size = await stat(output).then(
      (s) => s.size,
      () => 0
    )
    if (size === 0) throw new DwgError('failed')
    if (size > MAX_DXF_OUTPUT_BYTES) throw new DwgError('too-large')
    return await readFile(output, 'utf8')
  } catch (e) {
    if (e instanceof DwgError) throw e
    throw new DwgError('failed')
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true })
    converting = false
  }
}
