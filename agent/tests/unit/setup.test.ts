import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  collectAnswers,
  DEFAULT_BOOKING,
  DEFAULT_PROFILE,
  formatEnvFile,
  JUDGE_EMPTY_NOTE,
  knownAnswersFrom,
  loadExistingSetup,
  parseEnvFile,
  renderSetupFiles,
  validateBooking,
  validateJudgeKey,
  validateLlmKey,
  validateMortarUrl,
  validateProfile,
  writeSetupFiles
} from '../../src/setup/logic.js'
import { tmpDir } from '../support/tmp.js'

const TEMPLATE = "gateway:\n  hostDataDir: ''\n"

describe('setup validators', () => {
  it('accepts only https origins without paths', () => {
    expect(validateMortarUrl('https://mortar.example.com')).toEqual({ ok: true, value: 'https://mortar.example.com' })
    expect(validateMortarUrl('https://mortar.example.com/')).toEqual({ ok: true, value: 'https://mortar.example.com' })
    expect(validateMortarUrl('http://mortar.example.com').ok).toBe(false)
    expect(validateMortarUrl('https://mortar.example.com/api/mcp').ok).toBe(false)
    expect(validateMortarUrl('https://user:pass@mortar.example.com').ok).toBe(false)
    expect(validateMortarUrl('not a url').ok).toBe(false)
  })

  it('validates keys, booking and profile', () => {
    expect(validateLlmKey('')).toMatchObject({ ok: false })
    expect(validateLlmKey('has space')).toMatchObject({ ok: false })
    expect(validateLlmKey('sk-test-123')).toEqual({ ok: true, value: 'sk-test-123' })
    expect(validateJudgeKey('')).toEqual({ ok: true, value: '' })
    expect(validateJudgeKey('bad\nkey')).toMatchObject({ ok: false })
    expect(validateBooking('')).toEqual({ ok: true, value: DEFAULT_BOOKING })
    expect(validateBooking('bk-1234')).toEqual({ ok: true, value: 'BK-1234' })
    expect(validateBooking('BK-12')).toMatchObject({ ok: false })
    expect(validateProfile('')).toEqual({ ok: true, value: DEFAULT_PROFILE })
    expect(validateProfile('bad profile')).toMatchObject({ ok: false })
  })

  it('round-trips env files and refuses line breaks', () => {
    const text = formatEnvFile([
      ['A', 'one'],
      ['B', '']
    ])
    expect(parseEnvFile(text)).toEqual({ A: 'one', B: '' })
    expect(() => formatEnvFile([['A', 'bad\nvalue']])).toThrow()
  })
})

describe('setup question flow and file writing', () => {
  it('re-prompts on wrong answers and notes empty judge key', async () => {
    const queue = [
      'http://wrong.example.com',
      'https://mortar.example.com/',
      '',
      'sk-model-secret',
      '',
      'bad',
      'BK-9010',
      'sales-test'
    ]
    const said: string[] = []
    const answers = await collectAnswers(
      {},
      {
        ask: async () => queue.shift() ?? '',
        say: (line) => said.push(line)
      }
    )
    expect(answers).toEqual({
      mortarUrl: 'https://mortar.example.com',
      llmApiKey: 'sk-model-secret',
      typesafeApiKey: '',
      booking: 'BK-9010',
      profile: 'sales-test'
    })
    expect(said).toContain(JUDGE_EMPTY_NOTE)
    expect(said.length).toBe(4)
  })

  it('writes all six files with 0600 mode and preserves every key on re-run', async () => {
    const dir = tmpDir()
    const makeKey = (() => {
      let n = 0
      return () => (++n).toString(16).padStart(64, '0')
    })()

    const first = renderSetupFiles(
      {
        mortarUrl: 'https://mortar.example.com',
        llmApiKey: 'sk-first',
        typesafeApiKey: '',
        booking: 'BK-9009',
        profile: 'sales-nurul-aina'
      },
      loadExistingSetup(dir),
      { hostConfigDir: dir, dashboardPort: 19980 },
      TEMPLATE,
      makeKey
    )
    writeSetupFiles(dir, first)

    expect(statSync(dir).mode & 0o777).toBe(0o700)
    for (const name of [
      'compose.env',
      'external.env',
      'internal.env',
      'gateway.env',
      'config.yml',
      'mortar-variables.txt'
    ]) {
      expect(existsSync(join(dir, name))).toBe(true)
      expect(statSync(join(dir, name)).mode & 0o777).toBe(0o600)
    }
    expect(readFileSync(join(dir, 'config.yml'), 'utf8')).toContain("hostDataDir: '/data'")

    const ext = parseEnvFile(readFileSync(join(dir, 'external.env'), 'utf8'))
    const intl = parseEnvFile(readFileSync(join(dir, 'internal.env'), 'utf8'))
    const gw = parseEnvFile(readFileSync(join(dir, 'gateway.env'), 'utf8'))
    const mortarVars = parseEnvFile(readFileSync(join(dir, 'mortar-variables.txt'), 'utf8'))

    expect(ext['OWNER_TOKEN']).toBe(gw['CHILD_TOKEN_EXTERNAL'])
    expect(intl['OWNER_TOKEN']).toBe(gw['CHILD_TOKEN_INTERNAL'])
    expect(ext['OWNER_TOKEN']).not.toBe(gw['OWNER_TOKEN'])
    expect(intl['OWNER_TOKEN']).not.toBe(gw['OWNER_TOKEN'])
    expect(mortarVars).toEqual({
      WHATSAPP_INTAKE_KEY: gw['WHATSAPP_INTAKE_KEY'],
      WHATSAPP_BOOKINGS: 'BK-9009',
      AGENT_EXTERNAL_KEY: ext['MORTAR_KEY'],
      AGENT_EXTERNAL_BOOKINGS: 'BK-9009',
      AGENT_INTERNAL_KEY: intl['MORTAR_KEY'],
      AGENT_INTERNAL_PROFILE: 'sales-nurul-aina'
    })

    // Re-run asks nothing (even with empty judge key) and keeps all keys.
    const existing = loadExistingSetup(dir)
    const known = knownAnswersFrom(existing)
    const asked: string[] = []
    const secondAnswers = await collectAnswers(
      known,
      {
        ask: async (p) => {
          asked.push(p)
          return ''
        },
        say: () => {}
      },
      undefined,
      true
    )
    expect(asked).toEqual([])
    const second = renderSetupFiles(
      secondAnswers,
      existing,
      { hostConfigDir: dir, dashboardPort: 9999 },
      TEMPLATE,
      () => 'f'.repeat(64)
    )
    expect(second.gatewayEnv).toBe(first.gatewayEnv)
    expect(second.externalEnv).toBe(first.externalEnv)
    expect(second.internalEnv).toBe(first.internalEnv)
    expect(second.mortarVariables).toBe(first.mortarVariables)
    expect(second.configYml).toBeUndefined()
    expect(parseEnvFile(second.composeEnv)['DASHBOARD_PORT']).toBe('19980')
  })

  it('finishes cleanly after a partial write', () => {
    const dir = tmpDir()
    const extToken = 'a'.repeat(64)
    const extMortar = 'b'.repeat(64)
    writeFileSync(
      join(dir, 'external.env'),
      formatEnvFile([
        ['MORTAR_KEY', extMortar],
        ['LLM_API_KEY', 'sk-saved'],
        ['TYPESAFE_API_KEY', ''],
        ['OWNER_TOKEN', extToken]
      ]),
      { mode: 0o600 }
    )
    const existing = loadExistingSetup(dir)
    const files = renderSetupFiles(
      {
        mortarUrl: 'https://mortar.example.com',
        llmApiKey: 'sk-saved',
        typesafeApiKey: '',
        booking: 'BK-9009',
        profile: 'sales-nurul-aina'
      },
      existing,
      { hostConfigDir: dir, dashboardPort: 19980 },
      TEMPLATE,
      () => 'c'.repeat(64)
    )
    writeSetupFiles(dir, files)
    const gw = parseEnvFile(readFileSync(join(dir, 'gateway.env'), 'utf8'))
    const mv = parseEnvFile(readFileSync(join(dir, 'mortar-variables.txt'), 'utf8'))
    expect(gw['CHILD_TOKEN_EXTERNAL']).toBe(extToken)
    expect(mv['AGENT_EXTERNAL_KEY']).toBe(extMortar)
  })
})
