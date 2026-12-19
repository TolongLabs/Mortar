import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ToolResult } from './types'

// This file is bundled once and run inside the sandbox. It knows three read
// tools and nothing else, and it never throws.

const MAX_QUERY = 200
const MAX_MATCHES = 200
const MAX_LINE = 200

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/

/** The one naming rule, shared with createSandbox: an allow-list, never a deny-list, and no `..` anywhere. */
export function isBareName(name: unknown): name is string {
  return typeof name === 'string' && NAME_RE.test(name) && !name.includes('..')
}

const fail = (output: string): ToolResult => ({ ok: false, output })

function cap(text: string, maxBytes: number): string {
  const buf = Buffer.from(text, 'utf8')
  if (buf.length <= maxBytes) return text
  return buf.subarray(0, Math.max(0, maxBytes - 16)).toString('utf8') + '\n[truncated]'
}

/** Returns the text, or null when the bytes are binary (a NUL, or not valid UTF-8). */
function asText(buf: Buffer): string | null {
  if (buf.includes(0)) return null
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    return null
  }
}

function sniff(buf: Buffer): string {
  const head = buf.subarray(0, 8).toString('latin1')
  if (head.startsWith('%PDF')) return 'pdf'
  if (head.startsWith('\x89PNG')) return 'png'
  if (head.startsWith('\xff\xd8\xff')) return 'jpeg'
  if (head.startsWith('PK')) return 'zip'
  return 'binary'
}

function readOne(dir: string, name: unknown): { buf: Buffer } | ToolResult {
  if (!isBareName(name)) return fail('Bad file name.')
  const path = join(dir, name)
  const st = lstatSync(path, { throwIfNoEntry: false })
  if (!st || !st.isFile()) return fail('No such file.')
  return { buf: readFileSync(path) }
}

function listFiles(dir: string): ToolResult {
  const rows = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => `${e.name}\t${lstatSync(join(dir, e.name)).size} bytes`)
    .sort()
  return { ok: true, output: rows.join('\n') || '(no files)' }
}

function readFile(dir: string, name: unknown): ToolResult {
  const got = readOne(dir, name)
  if (!('buf' in got)) return got
  const text = asText(got.buf)
  if (text === null) {
    return {
      ok: true,
      output: `name: ${String(name)}\nsize: ${got.buf.length} bytes\ntype: ${sniff(got.buf)} (content not shown)`
    }
  }
  return { ok: true, output: text }
}

function searchText(dir: string, query: unknown): ToolResult {
  if (typeof query !== 'string' || query.length === 0 || query.length > MAX_QUERY) return fail('Bad query.')
  const needle = query.toLowerCase()
  const hits: string[] = []
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort()
  for (const name of names) {
    const text = asText(readFileSync(join(dir, name)))
    if (text === null) continue
    const lines = text.split('\n')
    for (let i = 0; i < lines.length && hits.length < MAX_MATCHES; i++) {
      if (lines[i].toLowerCase().includes(needle)) hits.push(`${name}:${i + 1}: ${lines[i].slice(0, MAX_LINE)}`)
    }
  }
  return { ok: true, output: hits.join('\n') || 'No matches.' }
}

/** Runs one tool call given as JSON text. Never throws. */
export function handle(raw: string, dir: string, maxBytes: number): ToolResult {
  try {
    const call = JSON.parse(raw) as { name?: unknown; args?: Record<string, unknown> | null }
    const args = call.args && typeof call.args === 'object' ? call.args : {}
    let result: ToolResult
    if (call.name === 'list_files') result = listFiles(dir)
    else if (call.name === 'read_file') result = readFile(dir, args.name)
    else if (call.name === 'search_text') result = searchText(dir, args.query)
    else result = fail('Unknown tool.')
    return { ok: result.ok, output: cap(result.output, maxBytes) }
  } catch {
    return fail('The tool could not run.')
  }
}

// Only the sandbox sets this, so importing the file (tests, the bundler) runs nothing.
if (process.env.WA_SANDBOX_RUNNER === '1') {
  const maxBytes = Number(process.argv[2]) || 65536
  let raw = ''
  try {
    raw = readFileSync(0, 'utf8')
  } catch {
    raw = ''
  }
  process.stdout.write(JSON.stringify(handle(raw, '/data', maxBytes)))
}
