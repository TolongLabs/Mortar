import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Pure question validation, env reconciliation and owner-only file writing for setup.sh.
// Values never appear in error messages or logs.

export const DEFAULT_BOOKING = 'BK-9009'
export const DEFAULT_PROFILE = 'sales-nurul-aina'
export const DEFAULT_DASHBOARD_PORT = 9980
export const JUDGE_EMPTY_NOTE = 'No judge key entered. Auto effort will use Normal, and no notes will be kept.'

export interface SetupAnswers {
  mortarUrl: string
  llmApiKey: string
  typesafeApiKey: string
  booking: string
  profile: string
}

export interface SetupMeta {
  hostConfigDir: string
  dashboardPort: number
  agentImage?: string
  bridgeImage?: string
}

export interface ExistingSetup {
  compose: Record<string, string>
  external: Record<string, string>
  internal: Record<string, string>
  gateway: Record<string, string>
  hasConfigYml: boolean
  hasMortarVariables: boolean
}

export interface KnownAnswers {
  mortarUrl?: string
  llmApiKey?: string
  typesafeApiKey?: string
  booking?: string
  profile?: string
}

export type ValidationResult = { ok: true; value: string } | { ok: false; error: string }

const HEX_64 = /^[0-9a-f]{64}$/
const BOOKING_RE = /^BK-\d{4,6}$/
const PROFILE_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/
const CONTROL_OR_SPACE = /[\s\p{Cc}]/u

export function validateMortarUrl(raw: string): ValidationResult {
  const trimmed = raw.trim()
  if (!trimmed) return { ok: false, error: 'Enter the Mortar address, starting with https://.' }
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return { ok: false, error: 'Enter a valid https address with no path, like https://mortar.example.com.' }
  }
  if (url.protocol !== 'https:') {
    return { ok: false, error: 'Mortar must use https://.' }
  }
  if (url.username || url.password) {
    return { ok: false, error: 'Do not include a username or password in the address.' }
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    return { ok: false, error: 'Enter only the origin, with no path, query or #, like https://mortar.example.com.' }
  }
  return { ok: true, value: url.origin }
}

export function validateLlmKey(raw: string): ValidationResult {
  const trimmed = raw.trim()
  if (!trimmed) return { ok: false, error: 'The model key is required.' }
  if (CONTROL_OR_SPACE.test(trimmed)) return { ok: false, error: 'The model key cannot contain spaces or line breaks.' }
  return { ok: true, value: trimmed }
}

export function validateJudgeKey(raw: string): ValidationResult {
  const trimmed = raw.trim()
  if (!trimmed) return { ok: true, value: '' }
  if (CONTROL_OR_SPACE.test(trimmed)) return { ok: false, error: 'The judge key cannot contain spaces or line breaks.' }
  return { ok: true, value: trimmed }
}

export function validateBooking(raw: string): ValidationResult {
  const value = (raw.trim() || DEFAULT_BOOKING).toUpperCase()
  if (!BOOKING_RE.test(value)) {
    return { ok: false, error: 'Booking must look like BK-9009 (BK- followed by 4 to 6 digits).' }
  }
  return { ok: true, value }
}

export function validateProfile(raw: string): ValidationResult {
  const value = raw.trim() || DEFAULT_PROFILE
  if (!PROFILE_RE.test(value)) {
    return { ok: false, error: 'Staff profile may use only letters, digits, dots, dashes and underscores.' }
  }
  return { ok: true, value }
}

export function validatePort(raw: number | string | undefined): number {
  const value = raw === undefined || raw === '' ? DEFAULT_DASHBOARD_PORT : Number(raw)
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error('DASHBOARD_PORT must be a number from 1 to 65535.')
  }
  return value
}

export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) continue
    out[key] = line.slice(eq + 1)
  }
  return out
}

export function formatEnvFile(entries: readonly (readonly [string, string])[]): string {
  for (const [key, value] of entries) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw new Error(`Invalid environment key: ${key}`)
    if (/\p{Cc}/u.test(value)) throw new Error(`Invalid characters in value for ${key}`)
  }
  return `${entries.map(([key, value]) => `${key}=${value}`).join('\n')}\n`
}

function readEnvIfExists(file: string): Record<string, string> {
  if (!existsSync(file)) return {}
  return parseEnvFile(readFileSync(file, 'utf8'))
}

export function loadExistingSetup(configDir: string): ExistingSetup {
  return {
    compose: readEnvIfExists(join(configDir, 'compose.env')),
    external: readEnvIfExists(join(configDir, 'external.env')),
    internal: readEnvIfExists(join(configDir, 'internal.env')),
    gateway: readEnvIfExists(join(configDir, 'gateway.env')),
    hasConfigYml: existsSync(join(configDir, 'config.yml')),
    hasMortarVariables: existsSync(join(configDir, 'mortar-variables.txt'))
  }
}

export function knownAnswersFrom(existing: ExistingSetup): KnownAnswers {
  const known: KnownAnswers = {}
  const url = existing.compose['MORTAR_URL']
  const checkedUrl = url ? validateMortarUrl(url) : undefined
  if (checkedUrl?.ok) known.mortarUrl = checkedUrl.value
  const llm = existing.external['LLM_API_KEY'] || existing.internal['LLM_API_KEY']
  const checkedLlm = llm ? validateLlmKey(llm) : undefined
  if (checkedLlm?.ok) known.llmApiKey = checkedLlm.value
  if (Object.hasOwn(existing.external, 'TYPESAFE_API_KEY')) {
    known.typesafeApiKey = existing.external['TYPESAFE_API_KEY'] ?? ''
  } else if (Object.hasOwn(existing.internal, 'TYPESAFE_API_KEY')) {
    known.typesafeApiKey = existing.internal['TYPESAFE_API_KEY'] ?? ''
  }
  const booking = existing.compose['AGENT_BOOKING']
  const checkedBooking = booking ? validateBooking(booking) : undefined
  if (checkedBooking?.ok) known.booking = checkedBooking.value
  const profile = existing.compose['AGENT_PROFILE']
  const checkedProfile = profile ? validateProfile(profile) : undefined
  if (checkedProfile?.ok) known.profile = checkedProfile.value
  return known
}

export interface Prompter {
  ask(prompt: string, opts?: { secret?: boolean }): Promise<string>
  say(line: string): void
}

async function askUntilValid(
  prompter: Prompter,
  prompt: string,
  validate: (raw: string) => ValidationResult,
  opts?: { secret?: boolean }
): Promise<string> {
  for (;;) {
    const raw = await prompter.ask(prompt, opts)
    const checked = validate(raw)
    if (checked.ok) return checked.value
    prompter.say(checked.error)
  }
}

export async function collectAnswers(
  known: KnownAnswers,
  prompter: Prompter,
  provided?: Partial<Record<keyof SetupAnswers, string>>,
  noninteractive = false
): Promise<SetupAnswers> {
  const resolveField = async (
    field: keyof SetupAnswers,
    prompt: string,
    validate: (raw: string) => ValidationResult,
    opts?: { secret?: boolean; onEmpty?: string }
  ): Promise<string> => {
    const existing = known[field]
    if (existing !== undefined) return existing
    if (noninteractive) {
      const checked = validate(provided?.[field] ?? '')
      if (!checked.ok) throw new Error(`${field}: ${checked.error}`)
      if (checked.value === '' && opts?.onEmpty) prompter.say(opts.onEmpty)
      return checked.value
    }
    const value = await askUntilValid(prompter, prompt, validate, opts)
    if (value === '' && opts?.onEmpty) prompter.say(opts.onEmpty)
    return value
  }

  const mortarUrl = await resolveField(
    'mortarUrl',
    'Mortar HTTPS address (e.g. https://mortar.example.com): ',
    validateMortarUrl
  )
  const llmApiKey = await resolveField('llmApiKey', 'Model API key (hidden): ', validateLlmKey, { secret: true })
  const typesafeApiKey = await resolveField(
    'typesafeApiKey',
    'Judge API key (hidden, Enter to skip): ',
    validateJudgeKey,
    { secret: true, onEmpty: JUDGE_EMPTY_NOTE }
  )
  const booking = await resolveField('booking', `Booking ID [${DEFAULT_BOOKING}]: `, validateBooking)
  const profile = await resolveField('profile', `Staff profile [${DEFAULT_PROFILE}]: `, validateProfile)
  return { mortarUrl, llmApiKey, typesafeApiKey, booking, profile }
}

const generateHexKey = () => randomBytes(32).toString('hex')

function pickHexKey(candidates: readonly (string | undefined)[], generate: () => string): string {
  for (const candidate of candidates) {
    if (candidate && HEX_64.test(candidate)) return candidate
  }
  return generate()
}

export interface RenderedFiles {
  composeEnv: string
  externalEnv: string
  internalEnv: string
  gatewayEnv: string
  mortarVariables: string
  configYml?: string
}

export function renderSetupFiles(
  answers: SetupAnswers,
  existing: ExistingSetup,
  meta: SetupMeta,
  templateConfigYml?: string,
  generate: () => string = generateHexKey
): RenderedFiles {
  const intakeKey = pickHexKey([existing.gateway['WHATSAPP_INTAKE_KEY']], generate)
  const externalMortarKey = pickHexKey([existing.external['MORTAR_KEY']], generate)
  const internalMortarKey = pickHexKey([existing.internal['MORTAR_KEY']], generate)
  const ownerToken = pickHexKey([existing.gateway['OWNER_TOKEN']], generate)
  const childTokenExternal = pickHexKey(
    [existing.gateway['CHILD_TOKEN_EXTERNAL'], existing.external['OWNER_TOKEN']],
    generate
  )
  const childTokenInternal = pickHexKey(
    [existing.gateway['CHILD_TOKEN_INTERNAL'], existing.internal['OWNER_TOKEN']],
    generate
  )

  const dashboardPort = existing.compose['DASHBOARD_PORT']
    ? validatePort(existing.compose['DASHBOARD_PORT'])
    : validatePort(meta.dashboardPort)
  const agentImage = existing.compose['AGENT_IMAGE'] || meta.agentImage || 'mortar-agent:local'
  const bridgeImage = existing.compose['BRIDGE_IMAGE'] || meta.bridgeImage || 'mortar-bridge:local'

  const composeEnv = formatEnvFile([
    ['MORTAR_AGENT_HOME', meta.hostConfigDir],
    ['DASHBOARD_PORT', String(dashboardPort)],
    ['MORTAR_URL', answers.mortarUrl],
    ['MORTAR_MCP_URL', `${answers.mortarUrl}/api/mcp`],
    ['AGENT_BOOKING', answers.booking],
    ['AGENT_PROFILE', answers.profile],
    ['AGENT_IMAGE', agentImage],
    ['BRIDGE_IMAGE', bridgeImage]
  ])

  const childEnv = (mortarKey: string, childOwnerToken: string) =>
    formatEnvFile([
      ['MORTAR_KEY', mortarKey],
      ['LLM_API_KEY', answers.llmApiKey],
      ['TYPESAFE_API_KEY', answers.typesafeApiKey],
      ['OWNER_TOKEN', childOwnerToken]
    ])

  const gatewayEnv = formatEnvFile([
    ['WHATSAPP_INTAKE_KEY', intakeKey],
    ['OWNER_TOKEN', ownerToken],
    ['CHILD_TOKEN_EXTERNAL', childTokenExternal],
    ['CHILD_TOKEN_INTERNAL', childTokenInternal]
  ])

  const mortarVariables = formatEnvFile([
    ['WHATSAPP_INTAKE_KEY', intakeKey],
    ['WHATSAPP_BOOKINGS', answers.booking],
    ['AGENT_EXTERNAL_KEY', externalMortarKey],
    ['AGENT_EXTERNAL_BOOKINGS', answers.booking],
    ['AGENT_INTERNAL_KEY', internalMortarKey],
    ['AGENT_INTERNAL_PROFILE', answers.profile]
  ])

  let configYml: string | undefined
  if (!existing.hasConfigYml && templateConfigYml !== undefined) {
    configYml = templateConfigYml.replace("hostDataDir: ''", "hostDataDir: '/data'")
    if (!configYml.includes("hostDataDir: '/data'")) {
      throw new Error('Could not set hostDataDir in config.yml template.')
    }
  }

  return {
    composeEnv,
    externalEnv: childEnv(externalMortarKey, childTokenExternal),
    internalEnv: childEnv(internalMortarKey, childTokenInternal),
    gatewayEnv,
    mortarVariables,
    ...(configYml !== undefined ? { configYml } : {})
  }
}

export function writeFileAtomic(file: string, content: string): void {
  const next = `${file}.next`
  writeFileSync(next, content, { mode: 0o600 })
  chmodSync(next, 0o600)
  renameSync(next, file)
}

export function writeSetupFiles(configDir: string, files: RenderedFiles): void {
  mkdirSync(configDir, { recursive: true, mode: 0o700 })
  try {
    chmodSync(configDir, 0o700)
  } catch {
    // Bind mounts on macOS or restricted filesystems may refuse chmod on the mount root.
  }
  // Write env files before mortar-variables.txt so an interrupted run finishes cleanly next time.
  writeFileAtomic(join(configDir, 'external.env'), files.externalEnv)
  writeFileAtomic(join(configDir, 'internal.env'), files.internalEnv)
  writeFileAtomic(join(configDir, 'gateway.env'), files.gatewayEnv)
  writeFileAtomic(join(configDir, 'compose.env'), files.composeEnv)
  if (files.configYml !== undefined) {
    writeFileAtomic(join(configDir, 'config.yml'), files.configYml)
  }
  writeFileAtomic(join(configDir, 'mortar-variables.txt'), files.mortarVariables)
}
