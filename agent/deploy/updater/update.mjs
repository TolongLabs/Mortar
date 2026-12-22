// Keeps this host on the newest commit of main that changed the agent and passed the Agent workflow.
//   node update.mjs              one pass; a timer runs it each minute
// It reads a public repository, so it holds no GitHub credential. It never touches the bridge, the token map or a
// memory volume. A person replaces the installed copy: a merge must not rewrite its own gate.
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import * as fs from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const HOME = process.env.MORTAR_AGENT_HOME ?? join(homedir(), 'mortar-agent')
const RUN = join(HOME, 'run')
const OWN = join(HOME, 'updater')
const APP = join(HOME, 'app')
const HOLD = join(HOME, 'HOLD')
const STATE = join(OWN, 'state.json')
const ENV = join(RUN, '.env')

/** `updater/settings.json` replaces any of these, for a test copy. */
const settings = {
  remote: 'https://github.com/TolongLabs/Mortar.git',
  runs: 'https://api.github.com/repos/TolongLabs/Mortar/actions/workflows/agent.yml/runs',
  project: 'run',
  gateway: 'mortar-gateway',
  dashboard: 'http://127.0.0.1:9980',
  trial: 'mortar-trial',
  arch: process.arch === 'arm64' ? 'arm64' : 'amd64',
  freeGb: 10,
  keep: 3,
  askSeconds: 120,
  healthSeconds: 90,
  settleSeconds: 5,
  ...readJson(join(OWN, 'settings.json'), {})
}
/** A change here needs a person: going back over a new format could give one person's name to another. */
const FORMATS = ['src/group/config.ts', 'src/group/state.ts', 'src/config/schema.ts', 'src/storage/migrations']

const state = { running: '', refused: {}, releases: [], ...readJson(STATE, {}) }

function readJson(file, fallback) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback
}
function writeOwn(file, text) {
  fs.writeFileSync(`${file}.next`, text, { mode: 0o600 })
  fs.renameSync(`${file}.next`, file)
}
const save = () => writeOwn(STATE, `${JSON.stringify(state, null, 2)}\n`)
/** One line for each change of mind, so a wait of an hour is one line. */
function note(text) {
  if (state.note === text) return
  state.note = text
  save()
  const line = `${new Date().toISOString()} ${text}\n`
  fs.appendFileSync(join(OWN, 'update.log'), line, { mode: 0o600 })
  process.stdout.write(line)
}
/** Never repeats a command's own output: it can hold a value from an env file. */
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
const imageOf = (commit) => `mortar-agent:${short(commit)}`
const releaseOf = (commit) => join(HOME, 'releases', short(commit))

async function until(seconds, check) {
  for (const end = Date.now() + seconds * 1000; ; await sleep(1)) {
    if (await check().catch(() => false)) return true
    if (Date.now() > end) return false
  }
}

function newestAgentCommit() {
  if (!fs.existsSync(join(OWN, 'repo.git'))) sh('git', ['init', '--quiet', '--bare', join(OWN, 'repo.git')])
  git('fetch', '--quiet', '--no-tags', settings.remote, 'refs/heads/main:refs/heads/main')
  return git('log', '-1', '--format=%H', 'refs/heads/main', '--', 'agent')
}

/** 'success', 'failed', or 'wait' for a run that is missing, running or cancelled, and for no clear answer. */
async function checked(commit) {
  const url = `${settings.runs}?head_sha=${commit}&event=push&branch=main`
  const response = await fetch(url, {
    headers: { accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(20_000)
  })
  if (!response.ok) return 'wait'
  const run = (await response.json()).workflow_runs?.find((each) => each.head_sha === commit)
  if (run?.status !== 'completed' || run.conclusion === 'cancelled') return 'wait'
  return run.conclusion === 'success' ? 'success' : 'failed'
}

function build(commit) {
  const work = join(OWN, 'work')
  fs.rmSync(work, { recursive: true, force: true })
  fs.mkdirSync(join(work, 'agent'), { recursive: true, mode: 0o700 })
  git('archive', '--output', join(work, 'agent.tar'), `${commit}:agent`)
  sh('tar', ['-xf', join(work, 'agent.tar'), '-C', join(work, 'agent')])
  const file = join(work, 'agent/deploy/Dockerfile')
  const args = ['--build-arg', `TARGETARCH=${settings.arch}`, '--build-arg', `AIRA_BUILD_SHA=${commit}`]
  sh('docker', ['build', '--quiet', '--file', file, ...args, '--tag', imageOf(commit), join(work, 'agent')], {
    seconds: 1800
  })
  // The gateway runs outside a container, from the same files as the children.
  fs.mkdirSync(join(HOME, 'releases'), { recursive: true, mode: 0o700 })
  fs.rmSync(releaseOf(commit), { recursive: true, force: true })
  const container = sh('docker', ['create', imageOf(commit)]).trim()
  try {
    sh('docker', ['cp', `${container}:/app`, releaseOf(commit)], { seconds: 300 })
  } finally {
    sh('docker', ['rm', '--volumes', container])
  }
}

/** The new code reads the live config and a copy of the token map, and both children start with made-up keys. */
async function trial(commit) {
  const copy = join(OWN, 'work/state.json')
  if (fs.existsSync(join(RUN, 'group-state.json'))) fs.copyFileSync(join(RUN, 'group-state.json'), copy)
  const read = `
    const { loadGroupConfig } = await import(process.argv[1] + '/config.js')
    const { createGroupState } = await import(process.argv[1] + '/state.js')
    loadGroupConfig(process.argv[2]); createGroupState(process.argv[3])`
  const code = join(releaseOf(commit), 'dist/src/group')
  sh(process.execPath, ['--input-type=module', '--eval', read, code, join(RUN, 'group.yml'), copy])

  for (const scope of ['external', 'internal']) {
    const name = `${settings.trial}-${scope}`
    const env = {
      AGENT_SCOPE: scope,
      AGENT_CHAT: scope,
      ...(scope === 'external' ? { AGENT_BOOKING: 'BK-9009' } : {}),
      MORTAR_MCP_URL: 'https://mortar.invalid/api/mcp',
      MORTAR_KEY: randomBytes(32).toString('hex'),
      LLM_API_KEY: 'made-up',
      OWNER_TOKEN: randomBytes(32).toString('hex')
    }
    const flags = Object.entries(env).flatMap(([key, value]) => ['--env', `${key}=${value}`])
    const config = `${join(RUN, 'config.yml')}:/app/config.yml:ro`
    try {
      remove(name)
      sh('docker', [
        'run',
        '--detach',
        '--name',
        name,
        '--network',
        'none',
        '--read-only',
        '--tmpfs',
        '/tmp',
        '--volume',
        config,
        ...flags,
        imageOf(commit)
      ])
      const probe =
        "fetch('http://127.0.0.1:9881/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
      const up = await until(settings.healthSeconds, async () => {
        sh('docker', ['exec', name, 'node', '-e', probe])
        return true
      })
      if (!up) throw new Error(`the ${scope} child did not start`)
      for (const file of ['prompts/mortar.md', `prompts/mortar-${scope}.md`]) {
        const wanted = createHash('sha256')
          .update(fs.readFileSync(join(OWN, 'work/agent', file)))
          .digest('hex')
        if (!sh('docker', ['exec', name, 'sha256sum', file]).startsWith(wanted))
          throw new Error(`${file} is not the new one`)
      }
    } finally {
      remove(name)
    }
  }
}
function remove(name) {
  if (sh('docker', ['ps', '--all', '--quiet', '--filter', `name=^${name}$`]).trim())
    sh('docker', ['rm', '--force', '--volumes', name])
}

/** Only a plain `name:tag`: Compose drops quotes and spaces, and picks another image when the value is empty. */
function liveImage() {
  const lines = fs.readFileSync(ENV, 'utf8').match(/^\s*AGENT_IMAGE\b.*$/gm) ?? []
  const image = /^AGENT_IMAGE=([\w./-]+:[\w.-]+)$/.exec(lines[0] ?? '')?.[1]
  if (lines.length !== 1 || !image) throw new Error('run/.env needs one line AGENT_IMAGE=name:tag, without quotes')
  return image
}
const compose = (...args) =>
  sh('docker', ['compose', '--project-name', settings.project, '--file', join(RUN, 'compose.yml'), ...args], {
    cwd: RUN,
    seconds: 240
  })

/** The gateway's folder and both children are of this version. */
function inPlace({ image, app }) {
  const images = compose('ps', '--all', '--format', '{{.Image}}').trim().split('\n')
  return fs.realpathSync(APP) === fs.realpathSync(app) && images.length === 2 && images.every((each) => each === image)
}

/** The gateway stops first and starts last, so it never meets children of another version. The bridge keeps new messages. */
function switchTo({ image, app }) {
  sh('systemctl', ['--user', 'stop', settings.gateway])
  liveImage()
  writeOwn(
    ENV,
    fs.readFileSync(ENV, 'utf8').replace(/^AGENT_IMAGE=.*$/m, () => `AGENT_IMAGE=${image}`)
  )
  fs.rmSync(`${APP}.next`, { force: true })
  fs.symlinkSync(app, `${APP}.next`)
  fs.renameSync(`${APP}.next`, APP)
  compose('up', '--detach', '--wait')
  if (!inPlace({ image, app })) throw new Error('the children run another image')
  sh('systemctl', ['--user', 'start', settings.gateway])
}

/** The dashboard answers only once the gateway has read both groups. It asks the bridge and both children. */
async function active({ bridge = true } = {}) {
  const token = /^OWNER_TOKEN=(.*)$/m.exec(fs.readFileSync(join(RUN, 'gateway.env'), 'utf8'))?.[1] ?? ''
  const response = await fetch(`${settings.dashboard}/api/gateway/services`, {
    headers: { 'x-tolongai-token': token },
    signal: AbortSignal.timeout(10_000)
  })
  const services = Object.entries((await response.json()).services ?? {})
  const asked = services.filter(([name]) => bridge || name !== 'WhatsApp bridge')
  return response.ok && services.length === 4 && asked.every(([, each]) => each === 'active')
}
const healthy = async (options) => {
  if (!(await until(settings.healthSeconds, () => active(options)))) return false
  await sleep(settings.settleSeconds)
  return active(options).catch(() => false)
}

/**
 * Also the way out of a switch that was cut short, by a crash or a power cut. It stays pending, and runs again each
 * minute, until the version before is up. A bridge that is down is not this version's fault, and no reason to go on.
 */
async function goBack(why) {
  const { commit, before } = state.switching
  state.refused[commit] = why
  save()
  try {
    switchTo(before)
  } catch {
    // One child that does not start must not keep the gateway from the other group. A refused gateway never starts.
    if (fs.realpathSync(APP) === fs.realpathSync(before.app)) sh('systemctl', ['--user', 'start', settings.gateway])
  }
  if (!inPlace(before) || !(await healthy({ bridge: false }))) {
    process.exitCode = 1
    return note(`${short(commit)} refused: ${why}; THE VERSION BEFORE IT IS NOT HEALTHY, a person is needed`)
  }
  delete state.switching
  save()
  discard(commit)
  note(`${short(commit)} refused: ${why}; the version before it runs`)
}

/** Removes what this script built for a commit. */
function discard(commit) {
  if (commit === state.running) return
  fs.rmSync(releaseOf(commit), { recursive: true, force: true })
  if (sh('docker', ['images', '--quiet', imageOf(commit)]).trim()) sh('docker', ['rmi', imageOf(commit)])
}

function prune() {
  while (state.releases.length > settings.keep) discard(state.releases.shift())
  save()
}

async function main() {
  if (state.switching) return goBack('the switch was cut short')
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
  if (answer !== 'success')
    return note(
      `${short(commit)} ${answer === 'failed' ? 'failed its checks and is not installed' : 'waits for its checks'}`
    )

  const refuse = (why) => {
    state.refused[commit] = why
    note(`${short(commit)} refused: ${why}`)
  }
  if (!state.running) return note('no running commit is recorded; set it before the first update')
  const formats = git('diff', '--name-only', state.running, commit, '--', ...FORMATS.map((path) => `agent/${path}`))
  if (formats)
    return refuse(`it changes ${formats.split('\n').length} file(s) of a stored format, so a person installs it`)

  try {
    build(commit)
    await trial(commit)
  } catch (error) {
    // A download can fail once. The same failure three times is the commit's own.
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
  if (!(await active().catch(() => false))) return note('the live bot is not healthy, so nothing is changed')

  state.switching = { commit, before: { image: liveImage(), app: fs.realpathSync(APP) } }
  save()
  try {
    switchTo({ image: imageOf(commit), app: releaseOf(commit) })
    if (!(await healthy())) throw new Error('it was not healthy after the switch')
  } catch (error) {
    return goBack(error.message)
  }
  // Changes this script leaves alone, so a person knows of them.
  const byHand = git(
    'diff',
    '--name-only',
    state.running,
    commit,
    '--',
    'agent/scripts/bridge-once.mjs',
    'agent/deploy/updater'
  )
  state.running = commit
  state.releases.push(commit)
  delete state.switching
  save()
  note(`${short(commit)} runs${byHand ? '; a person installs the change to the bridge wrapper or this script' : ''}`)
  prune()
}

await main().catch((error) => {
  note(`stopped: ${error.message}`)
  process.exitCode = 1
})
