// Keeps a Docker Compose agent host on the newest commit of main that changed agent/ and passed the Agent workflow.
//   node compose-update.mjs              one pass; a timer runs it each minute
// Reads a public repository with no GitHub credential. Never touches net, bridge, session, token map or memory volumes.
// A person replaces this script and handles bridge, net, Compose bridge/net, format and updater changes.
// update.mjs exports nothing and runs at top level, so readJson, writeOwn, sh, until, short, checked and FORMATS are
// copied here from update.mjs rather than moving or changing that file.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import * as fs from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const HOME = process.env.MORTAR_AGENT_HOME ?? join(homedir(), '.mortar-agent')
const OWN = join(HOME, 'updater')
const HOLD = join(HOME, 'HOLD')
const STATE = join(OWN, 'state.json')
const ENV = join(HOME, 'compose.env')
const COMPOSE_DIR = join(OWN, 'compose')
const COMPOSE_REL = 'agent/deploy/mortar.compose.yml'
const SWITCH_SERVICES = ['gateway', 'external', 'internal']

/** Changes here need a person: going back over a new format could give one person's name to another. */
const FORMATS = ['src/group/config.ts', 'src/group/state.ts', 'src/config/schema.ts', 'src/storage/migrations']
/** Changes here are never applied automatically: the bridge, its Dockerfile and this updater stay manual. */
const BY_HAND = ['agent/bridge', 'agent/deploy/bridge.Dockerfile', 'agent/deploy/updater']

function readJson(file, fallback) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback
}
function envValue(file, key) {
  if (!fs.existsSync(file)) return ''
  const match = new RegExp(`^${key}=([^\\r\\n]*)$`, 'm').exec(fs.readFileSync(file, 'utf8'))
  return match?.[1] ?? ''
}

const rawSettings = readJson(join(OWN, 'settings.json'), {})
const settings = {
  remote: 'https://github.com/TolongLabs/Mortar.git',
  runs: 'https://api.github.com/repos/TolongLabs/Mortar/actions/workflows/agent.yml/runs',
  project: 'mortar-agent',
  composeFile: join(OWN, 'mortar.compose.yml'),
  composeOverrides: [],
  dashboard: `http://127.0.0.1:${envValue(ENV, 'DASHBOARD_PORT') || '9980'}`,
  trial: 'mortar-trial',
  imageRepo: 'mortar-agent',
  imageName: '',
  arch: process.arch === 'arm64' ? 'arm64' : 'amd64',
  freeGb: 10,
  keep: 3,
  askSeconds: 120,
  healthSeconds: 90,
  settleSeconds: 5,
  ...rawSettings
}

/** Read from its file only under the lock, so a run that waited never writes an old one back. */
const state = { running: '', refused: {}, releases: [] }

function writeOwn(file, text) {
  fs.writeFileSync(`${file}.next`, text, { mode: 0o600 })
  fs.renameSync(`${file}.next`, file)
}
const save = () => writeOwn(STATE, `${JSON.stringify(state, null, 2)}\n`)

/** One line for each change of mind so a long wait stays quiet; failed rollbacks pass always=true. */
function note(text, { always = false } = {}) {
  if (!always && state.note === text) return
  state.note = text
  save()
  const line = `${new Date().toISOString()} ${text}\n`
  fs.appendFileSync(join(OWN, 'update.log'), line, { mode: 0o600 })
  process.stdout.write(line)
}

/** Never repeats command output: it can hold a value from an env file. */
function sh(command, args, { seconds = 120, ...rest } = {}) {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: seconds * 1000,
      ...rest
    })
  } catch (error) {
    throw new Error(
      `${command} ${args.find((arg) => !arg.startsWith('-')) ?? ''} failed (${error.status ?? error.code})`
    )
  }
}

const git = (...args) => sh('git', ['--git-dir', join(OWN, 'repo.git'), ...args], { seconds: 300 }).trim()
const sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))
const short = (commit) => commit.slice(0, 12)
const imageOf = (commit) =>
  settings.imageName ? settings.imageName.replaceAll('{sha}', short(commit)) : `${settings.imageRepo}:${short(commit)}`
const composeSnapshot = (commit) => join(COMPOSE_DIR, `${short(commit)}.yml`)

async function until(seconds, check) {
  for (const end = Date.now() + seconds * 1000; ; await sleep(1)) {
    if (await check().catch(() => false)) return true
    if (Date.now() > end) return false
  }
}

/** The kernel holds the lock on this open file and lets go when the process ends, however it ends. */
function lock() {
  const fd = fs.openSync(join(OWN, 'lock'), 'a', 0o600)
  return spawnSync('flock', ['--nonblock', '3'], { stdio: ['ignore', 'ignore', 'ignore', fd] }).status === 0
}

function newestAgentCommit() {
  if (!fs.existsSync(join(OWN, 'repo.git'))) sh('git', ['init', '--quiet', '--bare', join(OWN, 'repo.git')])
  git('fetch', '--quiet', '--no-tags', settings.remote, 'refs/heads/main:refs/heads/main')
  return git('log', '-1', '--format=%H', 'refs/heads/main', '--', 'agent')
}

/** 'success', 'failed', or 'wait' for missing, running, cancelled, rate-limited or unreachable runs. */
async function checked(commit) {
  let response
  try {
    const url = `${settings.runs}?head_sha=${commit}&event=push&branch=main`
    response = await fetch(url, {
      headers: { accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(20_000)
    })
  } catch {
    return 'wait'
  }
  if (!response.ok) return 'wait'
  let body
  try {
    body = await response.json()
  } catch {
    return 'wait'
  }
  const run = body.workflow_runs?.find((each) => each.head_sha === commit)
  if (run?.status !== 'completed' || run.conclusion === 'cancelled') return 'wait'
  return run.conclusion === 'success' ? 'success' : 'failed'
}

function topBlocks(text) {
  const blocks = {}
  let key = ''
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const match = /^([A-Za-z0-9_-]+):/.exec(line)
    if (match) key = match[1]
    if (key) blocks[key] = `${blocks[key] ?? ''}${line}\n`
  }
  return blocks
}

function serviceBlocks(servicesText) {
  const blocks = {}
  let key = ''
  for (const line of servicesText.split('\n').slice(1)) {
    if (/^ {2}#/.test(line)) continue
    const match = /^ {2}([A-Za-z0-9_-]+):/.exec(line)
    if (match) key = match[1]
    if (key) blocks[key] = `${blocks[key] ?? ''}${line}\n`
  }
  return blocks
}

const normalizeBlock = (text) =>
  (text ?? '')
    .split('\n')
    .filter((line) => line.trim() !== '' && !/^\s*#/.test(line))
    .join('\n')

function composeProtectedChanged(oldText, newText) {
  const oldTop = topBlocks(oldText)
  const newTop = topBlocks(newText)
  const oldSvc = serviceBlocks(oldTop.services ?? '')
  const newSvc = serviceBlocks(newTop.services ?? '')
  if (!oldSvc.net || !newSvc.net || !oldSvc.bridge || !newSvc.bridge) return true
  if (normalizeBlock(oldSvc.net) !== normalizeBlock(newSvc.net)) return true
  if (normalizeBlock(oldSvc.bridge) !== normalizeBlock(newSvc.bridge)) return true
  for (const key of new Set([...Object.keys(oldTop), ...Object.keys(newTop)])) {
    if (!key.startsWith('x-')) continue
    const anchor = key.slice(2)
    const used =
      oldSvc.net.includes(`*${anchor}`) ||
      newSvc.net.includes(`*${anchor}`) ||
      oldSvc.bridge.includes(`*${anchor}`) ||
      newSvc.bridge.includes(`*${anchor}`)
    if (used && normalizeBlock(oldTop[key]) !== normalizeBlock(newTop[key])) return true
  }
  if (normalizeBlock(oldTop.networks) !== normalizeBlock(newTop.networks)) return true
  if (normalizeBlock(oldTop.volumes) !== normalizeBlock(newTop.volumes)) return true
  return false
}

function refusalReason(from, to) {
  const formats = git('diff', '--name-only', from, to, '--', ...FORMATS.map((path) => `agent/${path}`))
  if (formats) {
    return `it changes ${formats.split('\n').length} file(s) of a stored format, so a person installs it`
  }
  const byHand = git('diff', '--name-only', from, to, '--', ...BY_HAND)
  if (byHand) {
    return `it changes ${byHand.split('\n').length} file(s) of the bridge or updater, so a person installs it`
  }
  const composeDiff = git('diff', '--name-only', from, to, '--', COMPOSE_REL)
  if (composeDiff) {
    let oldText = ''
    let newText = ''
    try {
      oldText = git('show', `${from}:${COMPOSE_REL}`)
      newText = git('show', `${to}:${COMPOSE_REL}`)
    } catch {
      return 'it adds or removes the Compose file, so a person installs it'
    }
    if (composeProtectedChanged(oldText, newText)) {
      return 'it changes the net or bridge service in the Compose file, so a person installs it'
    }
  }
  return ''
}

function build(commit) {
  const work = join(OWN, 'work')
  fs.rmSync(work, { recursive: true, force: true })
  fs.mkdirSync(join(work, 'agent'), { recursive: true, mode: 0o700 })
  git('archive', '--output', join(work, 'agent.tar'), `${commit}:agent`)
  // With the modes of the archive: under a strict umask the image's own user could not read its files.
  sh('tar', ['-xpf', join(work, 'agent.tar'), '-C', join(work, 'agent')])
  const file = join(work, 'agent/deploy/Dockerfile')
  const args = ['--build-arg', `TARGETARCH=${settings.arch}`, '--build-arg', `AIRA_BUILD_SHA=${commit}`]
  sh('docker', ['build', '--quiet', '--file', file, ...args, '--tag', imageOf(commit), join(work, 'agent')], {
    seconds: 1800
  })
}

const composeBase = (
  file = settings.composeFile,
  project = settings.project,
  envFile = ENV,
  overrides = settings.composeOverrides
) => [
  'compose',
  '--project-name',
  project,
  ...(envFile ? ['--env-file', envFile] : []),
  '--file',
  file,
  ...overrides.flatMap((override) => ['--file', override])
]

const compose = (args, options = {}) =>
  sh('docker', [...composeBase(options.file, options.project, options.envFile, options.overrides), ...args], {
    cwd: options.cwd ?? HOME,
    seconds: options.seconds ?? 240
  })

function containerId(
  service,
  project = settings.project,
  file = settings.composeFile,
  envFile = ENV,
  overrides = settings.composeOverrides
) {
  return compose(['ps', '--quiet', service], { project, file, envFile, overrides }).trim()
}

function inspectContainer(id) {
  const out = sh('docker', [
    'inspect',
    '--format',
    '{{.Id}}\t{{.State.StartedAt}}\t{{.Config.Image}}\t{{.State.Status}}\t{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}',
    id
  ]).trim()
  const [cid = '', startedAt = '', image = '', status = '', health = ''] = out.split('\t')
  return { id: cid, startedAt, image, status, health }
}

function buildShaOf(id) {
  return sh('docker', ['exec', id, 'node', '-e', "process.stdout.write(process.env.AIRA_BUILD_SHA ?? '')"]).trim()
}

function trialComposeText(image, configMount) {
  return `services:
  external:
    image: ${image}
    read_only: true
    cap_drop: [ALL]
    security_opt: ['no-new-privileges:true']
    tmpfs: [/tmp]
    env_file: ['./trial-external.env']
    environment:
      AGENT_SCOPE: external
      AGENT_CHAT: external
      AGENT_HOSTNAME: external
      AGENT_BOOKING: BK-9009
      MORTAR_MCP_URL: https://mortar.invalid/api/mcp
      AIRA_CONFIG: /cfg/config.yml
    networks: [trial]
    volumes:
      - trial-external-data:/data${configMount}
    healthcheck:
      test: ['CMD', 'node', '-e', "fetch('http://127.0.0.1:9881/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 2s
      timeout: 5s
      retries: 30

  internal:
    image: ${image}
    read_only: true
    cap_drop: [ALL]
    security_opt: ['no-new-privileges:true']
    tmpfs: [/tmp]
    env_file: ['./trial-internal.env']
    environment:
      AGENT_SCOPE: internal
      AGENT_CHAT: internal
      AGENT_HOSTNAME: internal
      MORTAR_MCP_URL: https://mortar.invalid/api/mcp
      AIRA_CONFIG: /cfg/config.yml
    networks: [trial]
    volumes:
      - trial-internal-data:/data${configMount}
    healthcheck:
      test: ['CMD', 'node', '-e', "fetch('http://127.0.0.1:9881/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 2s
      timeout: 5s
      retries: 30

  gateway:
    image: ${image}
    command: ['node', 'dist/src/group/main.js']
    read_only: true
    cap_drop: [ALL]
    security_opt: ['no-new-privileges:true']
    tmpfs: [/tmp]
    env_file: ['./trial-gateway.env']
    environment:
      GROUP_CONFIG: /config/group.yml
      ALLOWED_FILE: /allowed/allowed-senders.json
      DASHBOARD_HOST: 127.0.0.1
      DASHBOARD_PORT: '9980'
      PUBLIC_PORT: '9980'
      MORTAR_URL: https://mortar.invalid
      AGENT_BOOKING: BK-9009
      AGENT_PROFILE: sales-demo
    networks: [trial]
    volumes:
      - trial-gateway-data:/config
      - trial-allowed:/allowed
      - trial-media:/media
    healthcheck:
      test: ['CMD', 'node', '-e', "fetch('http://127.0.0.1:9980/overview').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 2s
      timeout: 5s
      retries: 30

networks:
  trial:
    internal: true

volumes:
  trial-external-data:
  trial-internal-data:
  trial-gateway-data:
  trial-allowed:
  trial-media:
`
}

function trialParts(kind, project = state.trial) {
  const all = kind === 'container' ? ['--all'] : []
  const label = `label=com.docker.compose.project=${project}`
  const ids = sh('docker', [kind, 'ls', '--quiet', ...all, '--filter', label])
  return ids.split(/\s+/).filter(Boolean)
}

/** Found by label, so what a killed run left behind goes too. Only the trial this updater started: state.trial is its name. */
function removeTrial() {
  for (const kind of ['container', 'network', 'volume']) {
    const ids = trialParts(kind)
    if (ids.length > 0) sh('docker', [kind, 'rm', ...(kind === 'container' ? ['--force', '--volumes'] : []), ...ids])
    if (trialParts(kind).length > 0) throw new Error(`the trial left a ${kind} behind`)
  }
  delete state.trial
  save()
}

/** The new code reads the live group config and token map, with no network and no way to write. */
function readsStored(commit) {
  const code = `const { loadGroupConfig } = await import('/app/dist/src/group/config.js')
    const { createGroupState } = await import('/app/dist/src/group/state.js')
    createGroupState(loadGroupConfig('/config/group.yml').stateFile)`
  const volume = `${settings.project}_gateway-data:/config:ro`
  const locked = ['--rm', '--network', 'none', '--read-only', '--volume', volume, '--entrypoint', 'node']
  try {
    sh('docker', ['run', ...locked, imageOf(commit), '--input-type=module', '--eval', code])
  } catch {
    throw new Error('it cannot read the live groups')
  }
}

/** Starts a disconnected trial project with made-up keys and empty volumes, never touching live volumes or bridge. */
async function trial(commit) {
  const work = join(OWN, 'work')
  const trialDir = join(work, 'trial')
  fs.rmSync(trialDir, { recursive: true, force: true })
  fs.mkdirSync(trialDir, { recursive: true, mode: 0o700 })
  const trialFile = join(trialDir, 'trial.compose.yml')
  const trialConfig = join(trialDir, 'config.yml')
  const hostConfig = join(HOME, 'config.yml')
  const sourceConfig = fs.existsSync(hostConfig) ? hostConfig : join(work, 'agent/config.yml')
  let configMount = ''
  if (fs.existsSync(sourceConfig)) {
    const text = fs.readFileSync(sourceConfig, 'utf8').replace("hostDataDir: ''", "hostDataDir: '/data'")
    fs.writeFileSync(trialConfig, text)
    // It holds no key, and under rootless Docker the container's user is not this one.
    fs.chmodSync(trialConfig, 0o644)
    configMount = `\n      - ./config.yml:/cfg/config.yml:ro`
  }

  const ownerToken = randomBytes(32).toString('hex')
  const extToken = randomBytes(32).toString('hex')
  const intToken = randomBytes(32).toString('hex')
  const childEnv = (token) =>
    `MORTAR_KEY=${randomBytes(32).toString('hex')}\nLLM_API_KEY=made-up\nOWNER_TOKEN=${token}\n`
  fs.writeFileSync(join(trialDir, 'trial-external.env'), childEnv(extToken), { mode: 0o600 })
  fs.writeFileSync(join(trialDir, 'trial-internal.env'), childEnv(intToken), { mode: 0o600 })
  fs.writeFileSync(
    join(trialDir, 'trial-gateway.env'),
    `WHATSAPP_INTAKE_KEY=${randomBytes(32).toString('hex')}\nOWNER_TOKEN=${ownerToken}\nCHILD_TOKEN_EXTERNAL=${extToken}\nCHILD_TOKEN_INTERNAL=${intToken}\n`,
    { mode: 0o600 }
  )
  fs.writeFileSync(trialFile, trialComposeText(imageOf(commit), configMount), { mode: 0o600 })

  if (['container', 'network', 'volume'].some((kind) => trialParts(kind, settings.trial).length > 0)) {
    throw new Error('another project has the name of the trial')
  }
  state.trial = settings.trial
  save()
  const trialOpts = { project: settings.trial, file: trialFile, envFile: '', overrides: [], cwd: trialDir }
  try {
    compose(['up', '--detach', '--wait'], trialOpts)
    for (const service of SWITCH_SERVICES) {
      const id = containerId(service, settings.trial, trialFile, '', [])
      if (!id) throw new Error(`trial ${service} did not start`)
      const info = inspectContainer(id)
      if (info.status !== 'running' || info.health !== 'healthy') throw new Error(`trial ${service} is not healthy`)
      if (buildShaOf(id) !== commit) throw new Error(`trial ${service} runs another commit`)
      if (service !== 'gateway') {
        for (const prompt of ['prompts/mortar.md', `prompts/mortar-${service}.md`]) {
          const promptFile = join(work, 'agent', prompt)
          if (!fs.existsSync(promptFile)) continue
          const wanted = createHash('sha256').update(fs.readFileSync(promptFile)).digest('hex')
          if (!sh('docker', ['exec', id, 'sha256sum', prompt]).startsWith(wanted)) {
            throw new Error(`trial ${prompt} is not the new one`)
          }
        }
      }
    }
  } finally {
    fs.rmSync(trialDir, { recursive: true, force: true })
    removeTrial()
  }
}

/** Only a plain `name:tag`: Compose drops quotes and spaces, and picks another image when the value is empty. */
function liveImage() {
  const lines = fs.readFileSync(ENV, 'utf8').match(/^\s*AGENT_IMAGE\b.*$/gm) ?? []
  const image = /^AGENT_IMAGE=([\w./-]+:[\w.-]+)$/.exec(lines[0] ?? '')?.[1]
  if (lines.length !== 1 || !image) throw new Error('compose.env needs one line AGENT_IMAGE=name:tag, without quotes')
  return image
}

async function dashboardFetch(path) {
  const token = envValue(join(HOME, 'gateway.env'), 'OWNER_TOKEN')
  return fetch(`${settings.dashboard}${path}`, {
    headers: { 'x-tolongai-token': token },
    signal: AbortSignal.timeout(10_000)
  })
}

async function bridgeSnapshot() {
  const cid = containerId('bridge')
  if (!cid) return undefined
  const info = inspectContainer(cid)
  if (info.status !== 'running') return undefined
  let linkState = ''
  try {
    const response = await dashboardFetch('/api/phone')
    if (response.ok) {
      const body = await response.json()
      linkState = typeof body.state === 'string' ? body.state : ''
    }
  } catch {}
  return { id: info.id, startedAt: info.startedAt, linkState }
}

async function servicesActive() {
  const response = await dashboardFetch('/api/gateway/services')
  if (!response.ok) return false
  const entries = Object.entries((await response.json()).services ?? {})
  const checkedEntries = entries.filter(([name]) => name !== 'WhatsApp bridge')
  return checkedEntries.length === 3 && checkedEntries.every(([, status]) => status === 'active')
}

async function groupsConfigured() {
  const response = await dashboardFetch('/api/gateway/groups')
  if (!response.ok) return false
  const list = (await response.json()).groups
  if (!Array.isArray(list)) return false
  const active = list.filter((group) => !group.needsGroup)
  return active.some((group) => group.scope === 'external') && active.some((group) => group.scope === 'internal')
}

async function checkLive({ commit, image, bridgeBefore, requireBridgeLink }) {
  for (const service of SWITCH_SERVICES) {
    const id = containerId(service)
    if (!id) return `${service} is not running`
    const info = inspectContainer(id)
    if (info.image !== image) return `${service} runs another image`
    if (info.status !== 'running' || info.health !== 'healthy') return `${service} is not healthy`
    if (commit && buildShaOf(id) !== commit) return `${service} runs another commit`
  }
  if (!(await servicesActive().catch(() => false))) return 'not all three services are active'
  if (!(await groupsConfigured().catch(() => false))) return 'both groups are not configured'
  if (requireBridgeLink && bridgeBefore) {
    const after = await bridgeSnapshot().catch(() => undefined)
    if (!after?.linkState) return 'the bridge does not answer'
    if (after.id !== bridgeBefore.id) return 'the bridge container changed'
    if (after.startedAt !== bridgeBefore.startedAt) return 'the bridge restarted'
    if (bridgeBefore.linkState === 'connected' && after.linkState !== 'connected') {
      return 'the phone disconnected after the switch'
    }
    if (after.linkState !== bridgeBefore.linkState) return 'the bridge link state changed'
  }
  return ''
}

async function waitForLive(spec) {
  let reason = ''
  const ok = await until(settings.healthSeconds, async () => {
    reason = await checkLive(spec)
    return reason === ''
  })
  if (!ok) return reason || 'it was not healthy after the switch'
  await sleep(settings.settleSeconds)
  return checkLive(spec).catch(() => 'it was not healthy after the switch')
}

function writeComposeFrom(sourceFile, targetFile) {
  if (!sourceFile || !targetFile || !fs.existsSync(sourceFile)) return
  writeOwn(targetFile, fs.readFileSync(sourceFile, 'utf8'))
}

function switchTo({ image, composeSource, composeTarget }) {
  if (composeSource && composeTarget) writeComposeFrom(composeSource, composeTarget)
  liveImage()
  writeOwn(
    ENV,
    fs.readFileSync(ENV, 'utf8').replace(/^AGENT_IMAGE=.*$/m, () => `AGENT_IMAGE=${image}`)
  )
  compose(['up', '--detach', '--no-deps', '--force-recreate', '--wait', ...SWITCH_SERVICES])
}

/**
 * Finishes the way back after a failed switch or a killed run. Stays in state.switching until the old version is healthy,
 * so a failed rollback is retried and reported every minute. Never touches volumes or bridge.
 */
async function goBack(why) {
  const { commit, before, composeTarget } = state.switching
  const reason = state.switching.why || why
  state.refused[commit] = reason
  state.switching.why = reason
  save()
  try {
    switchTo({
      image: before.image,
      composeSource: before.composeFile,
      composeTarget
    })
  } catch {
    process.exitCode = 1
    return note(`${short(commit)} refused: ${reason}; THE VERSION BEFORE IT IS NOT HEALTHY, a person is needed`, {
      always: true
    })
  }
  const problem = await waitForLive({
    commit: before.commit,
    image: before.image,
    bridgeBefore: before.bridge,
    requireBridgeLink: false
  })
  if (problem) {
    process.exitCode = 1
    return note(
      `${short(commit)} refused: ${reason}; THE VERSION BEFORE IT IS NOT HEALTHY (${problem}), a person is needed`,
      { always: true }
    )
  }
  delete state.switching
  save()
  discard(commit)
  note(`${short(commit)} refused: ${reason}; the version before it runs`, { always: true })
}

function discard(commit) {
  if (!commit || commit === state.running) return
  if (state.switching && (commit === state.switching.commit || commit === state.switching.before?.commit)) return
  const image = imageOf(commit)
  if (sh('docker', ['images', '--quiet', image]).trim()) sh('docker', ['rmi', image])
  fs.rmSync(composeSnapshot(commit), { force: true })
}

function prune() {
  while (state.releases.length > settings.keep) discard(state.releases.shift())
  save()
}

function saveComposeSnapshot(commit) {
  fs.mkdirSync(COMPOSE_DIR, { recursive: true, mode: 0o700 })
  const dest = composeSnapshot(commit)
  if (fs.existsSync(settings.composeFile)) {
    writeOwn(dest, fs.readFileSync(settings.composeFile, 'utf8'))
  } else {
    writeOwn(dest, git('show', `${commit}:${COMPOSE_REL}`))
  }
  return dest
}

async function main() {
  if (settings.trial === settings.project) throw new Error('the trial needs a project name of its own')
  if (state.switching) return goBack('the switch was cut short')
  if (state.trial) removeTrial()
  if (fs.existsSync(HOLD)) return note('held by the HOLD file')
  const disk = fs.statfsSync(HOME)
  if (disk.bavail * disk.bsize < settings.freeGb * 1e9) return note(`less than ${settings.freeGb} GB of disk is free`)

  const tip = sh('git', ['ls-remote', settings.remote, 'refs/heads/main']).split(/\s/)[0]
  if (!tip || state.settled === tip) return
  const commit = newestAgentCommit()
  if (!commit || commit === state.running || state.refused[commit]) {
    state.settled = tip
    return save()
  }

  if (Date.now() < (state.askAfter ?? 0)) return
  state.askAfter = Date.now() + settings.askSeconds * 1000
  save()
  const answer = await checked(commit)
  if (answer !== 'success') {
    return note(
      `${short(commit)} ${answer === 'failed' ? 'failed its checks and is not installed' : 'waits for its checks'}`
    )
  }

  const refuse = (why) => {
    state.refused[commit] = why
    note(`${short(commit)} refused: ${why}`)
  }
  if (!state.running) return note('no running commit is recorded; set it before the first update')
  const blocked = refusalReason(state.running, commit)
  if (blocked) return refuse(blocked)

  let nextComposeFile = ''
  const composeChanged = Boolean(git('diff', '--name-only', state.running, commit, '--', COMPOSE_REL))
  if (composeChanged) {
    fs.mkdirSync(COMPOSE_DIR, { recursive: true, mode: 0o700 })
    nextComposeFile = composeSnapshot(commit)
    writeOwn(nextComposeFile, git('show', `${commit}:${COMPOSE_REL}`))
  }

  try {
    build(commit)
    await trial(commit)
    readsStored(commit)
  } catch (error) {
    // A download can fail once; the same failure three times is the commit's own.
    state.tries = { [commit]: (state.tries?.[commit] ?? 0) + 1 }
    if (state.tries[commit] >= 3) {
      discard(commit)
      return refuse(error.message)
    }
    return note(`${short(commit)} try ${state.tries[commit]}: ${error.message}`)
  }

  if (fs.existsSync(HOLD)) return note('held by the HOLD file')
  if (newestAgentCommit() !== commit) return note(`${short(commit)} was replaced by a newer commit`)
  if ((await checked(commit)) !== 'success') return note(`${short(commit)} no longer passes its checks`)

  const beforeImage = liveImage()
  const bridgeBefore = await bridgeSnapshot()
  if (!bridgeBefore?.linkState) return note('the live bridge does not answer, so nothing is changed')
  const liveBeforeProblem = await checkLive({
    commit: state.running,
    image: beforeImage,
    bridgeBefore,
    requireBridgeLink: false
  })
  if (liveBeforeProblem) return note(`the live bot is not healthy (${liveBeforeProblem}), so nothing is changed`)

  const beforeCompose = saveComposeSnapshot(state.running)
  state.switching = {
    commit,
    before: {
      commit: state.running,
      image: beforeImage,
      composeFile: beforeCompose,
      bridge: bridgeBefore
    },
    ...(composeChanged ? { composeTarget: settings.composeFile } : {})
  }
  save()

  try {
    switchTo({
      image: imageOf(commit),
      composeSource: nextComposeFile,
      composeTarget: composeChanged ? settings.composeFile : ''
    })
    const problem = await waitForLive({
      commit,
      image: imageOf(commit),
      bridgeBefore,
      requireBridgeLink: true
    })
    if (problem) throw new Error(problem)
  } catch (error) {
    return goBack(error.message)
  }

  state.running = commit
  state.releases.push(commit)
  delete state.switching
  save()
  note(`${short(commit)} runs`)
  prune()
}

if (lock()) {
  // Outside the try: its catch writes the state, and an unreadable one may hold the way back.
  Object.assign(state, readJson(STATE, {}))
  try {
    await main()
  } catch (error) {
    note(`stopped: ${error.message}`)
    process.exitCode = 1
  }
}
