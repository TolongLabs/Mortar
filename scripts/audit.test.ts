import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const BUN = execFileSync('which', ['bun'], { encoding: 'utf8' }).trim()

describe('audit', () => {
  it('fails with exit status and stderr when bun audit prints nothing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-'))
    const fakeBun = join(dir, 'bun')
    try {
      writeFileSync(fakeBun, '#!/bin/sh\nprintf "network error\\n" >&2\nexit 1\n')
      chmodSync(fakeBun, 0o755)
      const res = spawnSync(BUN, ['scripts/audit.ts'], {
        env: { ...process.env, PATH: `${dir}:${process.env.PATH ?? ''}` },
        encoding: 'utf8'
      })
      expect(res.status).toBe(1)
      expect(res.stderr).toContain('exit 1')
      expect(res.stderr).toContain('network error')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
