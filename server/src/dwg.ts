import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** A `dwg2dxf` run is cut off after this long. */
export const DWG_TIMEOUT_MS = 20_000
/** The largest drawing the server reads, uploaded as DXF or produced by a conversion (and the largest DWG taken in). */
export const MAX_DXF_BYTES = 10 * 1024 * 1024
/** `ulimit -f` in 512-byte blocks: 1 MiB above `MAX_DXF_BYTES`, so a runaway file is cut off just past the cap. */
const FILE_LIMIT_BLOCKS = (MAX_DXF_BYTES + 1024 * 1024) / 512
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
 * A drawing written by LibreDWG's own writer converts back with a BLOCKS section holding only block ends, and the
 * DXF reader in @mortar/core stops on that. The section carries nothing Mortar reads, so it is cut out.
 */
const BLOCKS_START = /(^|\n)[ \t]*0[ \t]*\r?\nSECTION[ \t]*\r?\n[ \t]*2[ \t]*\r?\nBLOCKS[ \t]*\r?\n/
const SECTION_END = /(?:^|\n)[ \t]*0[ \t]*\r?\nENDSEC[ \t]*(?:\r?\n|$)/
const BLOCK_ENTITY = /(?:^|\n)[ \t]*0[ \t]*\r?\nBLOCK[ \t]*\r?\n/

export function dropEmptyBlocks(dxf: string): string {
  const start = BLOCKS_START.exec(dxf)
  if (!start) return dxf
  // The section's own end is found first, so a section with nothing in it cannot run on into the next one.
  const rest = dxf.slice(start.index + start[0].length)
  const end = SECTION_END.exec(rest)
  if (!end || BLOCK_ENTITY.test(rest.slice(0, end.index))) return dxf
  return dxf.slice(0, start.index + start[1]!.length) + rest.slice(end.index + end[0].length)
}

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
      // paths travel as arguments ($1, $2), never inside the command text; the limits are chained so a failed one stops the run
      proc = Bun.spawn(
        [
          'sh',
          '-c',
          `ulimit -v ${MEMORY_LIMIT_KB} && ulimit -f ${FILE_LIMIT_BLOCKS} && exec dwg2dxf -y -o "$1" "$2"`,
          'sh',
          output,
          input
        ],
        {
          stdin: 'ignore',
          stdout: 'ignore',
          stderr: 'ignore',
          cwd: dir,
          env: { PATH: process.env.PATH ?? '', TMPDIR: dir }
        }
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
    // size first: a file cut off by the size limit (SIGXFSZ, exit 153) is too large, not unreadable
    const size = await stat(output).then(
      (s) => s.size,
      () => 0
    )
    if (size > MAX_DXF_BYTES) throw new DwgError('too-large')
    if (code >= CRITICAL_EXIT || size === 0) throw new DwgError('failed')
    return dropEmptyBlocks(await readFile(output, 'utf8'))
  } catch (e) {
    if (e instanceof DwgError) throw e
    throw new DwgError('failed')
  } finally {
    try {
      if (dir) await rm(dir, { recursive: true, force: true })
    } finally {
      converting = false
    }
  }
}
