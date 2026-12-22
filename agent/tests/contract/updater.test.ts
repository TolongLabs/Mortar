import { execFileSync, spawn } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

// The real updater and real git, with stand-ins for Docker, systemd, GitHub and the gateway's dashboard.

const SCRIPT = resolve('deploy/updater/update.mjs')
const TOKEN = 'a'.repeat(64)

/** An "image" is the folder it was built from. `BROKEN` in it fails that stage. */
const DOCKER = `#!/bin/bash
set -e
echo "docker $*" >> "$FAKE/calls"
arg() { local want=$1; shift; while [ $# -gt 0 ]; do [ "$1" = "$want" ] && { echo "$2"; return; }; shift; done; }
broken() { grep -qs "$2" "$FAKE/images/$1/BROKEN"; }
case "$1" in
  build) tag=$(arg --tag "$@"); from="\${@: -1}"; mkdir -p "$FAKE/images"; rm -rf "$FAKE/images/$tag"
    grep -qs build "$from/BROKEN" && exit 1; cp -r "$from" "$FAKE/images/$tag";;
  create) echo "$2";;
  cp) cp -r "$FAKE/images/\${2%:/app}" "$3";;
  ps) name=$(arg --filter "$@"); name=\${name#name=^}; name=\${name%$}; [ -e "$FAKE/trial-$name" ] && echo "$name" || true;;
  run) echo "\${@: -1}" > "$FAKE/trial-$(arg --name "$@")";;
  rm) rm -f "$FAKE/trial-\${@: -1}";;
  exec) image=$(cat "$FAKE/trial-$2"); if [ "$3" = node ]; then ! broken "$image" trial; else cd "$FAKE/images/$image" && sha256sum "$4"; fi;;
  rmi) rm -r "$FAKE/images/$2";;
  images) [ -e "$FAKE/images/$3" ] && echo x || true;;
  compose) if [ "$6" = ps ]; then cat "$FAKE/children" "$FAKE/children"; exit; fi
    [ -e "$FAKE/compose-down" ] && exit 1
    sed -n 's/^AGENT_IMAGE=//p' .env > "$FAKE/children"; ! broken "$(cat "$FAKE/children")" switch;;
esac
`
const SYSTEMCTL = `#!/bin/bash
echo "systemctl $*" >> "$FAKE/calls"
if [ "$2" = stop ]; then rm -f "$FAKE/gateway"; else readlink -f "$MORTAR_AGENT_HOME/app" > "$FAKE/gateway"; fi
`

let root: string
let home: string
let fake: string
let work: string
let server: Server
/** Newest first, as GitHub answers. */
let runs: { head_sha: string; event: string; branch: string; status: string; conclusion: string | null }[]
let githubDown: boolean
let onAsk: (() => void) | undefined

const git = (...args: string[]) => execFileSync('git', args, { cwd: work, encoding: 'utf8' }).trim()
const read = (file: string) => readFileSync(file, 'utf8').trim()
const state = () => JSON.parse(read(join(home, 'updater/state.json')))
const calls = () => (existsSync(join(fake, 'calls')) ? read(join(fake, 'calls')) : '')

/** Commits files to main. `checks` is what the Agent workflow says of that commit. */
function commit(files: Record<string, string>, checks: string | null = 'success'): string {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(work, file, '..'), { recursive: true })
    writeFileSync(join(work, file), text)
  }
  git('add', '-A')
  git('commit', '-qm', 'change')
  const sha = git('rev-parse', 'HEAD')
  report(sha, checks)
  return sha
}
function report(sha: string, checks: string | null, event = 'push', branch = 'main') {
  runs.unshift({ head_sha: sha, event, branch, status: checks ? 'completed' : 'in_progress', conclusion: checks })
}

function update(): Promise<number | null> {
  const env = { PATH: `${join(root, 'bin')}:${process.env['PATH']}`, HOME: root, MORTAR_AGENT_HOME: home, FAKE: fake }
  const child = spawn(process.execPath, [SCRIPT], { env, stdio: 'ignore' })
  return new Promise((done) => child.on('close', done))
}
/** Which commit the children and the gateway run, by the folder and image they were started from. */
const live = () => ({
  children: read(join(fake, 'children')),
  gateway: existsSync(join(fake, 'gateway')) ? read(join(fake, 'gateway')).split('/').pop() : 'stopped'
})
const at = (sha: string) => ({ children: `mortar-agent:${sha.slice(0, 12)}`, gateway: sha.slice(0, 12) })

let first: string

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'updater-')))
  home = join(root, 'mortar-agent')
  fake = join(root, 'fake')
  work = join(root, 'work')
  runs = []
  githubDown = false
  onAsk = undefined
  for (const dir of [fake, work, join(root, 'bin'), join(home, 'run'), join(home, 'updater')])
    mkdirSync(dir, { recursive: true })
  for (const [name, text] of [
    ['docker', DOCKER],
    ['systemctl', SYSTEMCTL]
  ] as const) {
    writeFileSync(join(root, 'bin', name), text)
    chmodSync(join(root, 'bin', name), 0o755)
  }
  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'test@example.com')
  git('config', 'user.name', 'Test')
  git('config', 'core.hooksPath', '/dev/null')
  first = commit({
    'agent/package.json': '{"type":"module"}',
    'agent/deploy/Dockerfile': 'FROM scratch',
    'agent/prompts/mortar.md': 'Be kind.',
    'agent/prompts/mortar-external.md': 'Papers only.',
    'agent/prompts/mortar-internal.md': 'Staff.',
    'agent/dist/src/group/config.js': 'export const loadGroupConfig = () => {}',
    'agent/dist/src/group/state.js': 'export const createGroupState = () => {}'
  })

  server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://x')
    if (url.pathname === '/runs') {
      response.statusCode = githubDown ? 403 : 200
      const asked = runs.filter((run) =>
        (['head_sha', 'event', 'branch'] as const).every((key) => [null, run[key]].includes(url.searchParams.get(key)))
      )
      onAsk?.()
      return response.end(JSON.stringify({ workflow_runs: asked }))
    }
    if (request.headers['x-tolongai-token'] !== TOKEN || !existsSync(join(fake, 'gateway'))) {
      response.statusCode = 401
      return response.end('{}')
    }
    const broken = join(read(join(fake, 'gateway')), 'BROKEN')
    const child = existsSync(broken) && read(broken) === 'live' ? 'down' : 'active'
    const bridge = existsSync(join(fake, 'bridge-down')) ? 'down' : 'active'
    response.end(
      JSON.stringify({
        services: { gateway: 'active', 'WhatsApp bridge': bridge, external: child, internal: 'active' }
      })
    )
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  // The host as the first version left it.
  const release = join(home, 'releases', first.slice(0, 12))
  mkdirSync(join(home, 'releases'))
  execFileSync('cp', ['-r', join(work, 'agent'), release])
  symlinkSync(release, join(home, 'app'))
  writeFileSync(join(fake, 'gateway'), release)
  writeFileSync(join(fake, 'children'), at(first).children)
  writeFileSync(join(home, 'run/.env'), `AGENT_IMAGE=${at(first).children}\nAGENT_BOOKING=BK-9009\n`)
  writeFileSync(join(home, 'run/gateway.env'), `OWNER_TOKEN=${TOKEN}\n`)
  writeFileSync(join(home, 'run/group-state.json'), '{"chats":{}}')
  for (const file of ['group.yml', 'config.yml', 'compose.yml']) writeFileSync(join(home, 'run', file), '')
  writeFileSync(join(home, 'updater/state.json'), JSON.stringify({ running: first, releases: [first] }))
  writeFileSync(
    join(home, 'updater/settings.json'),
    JSON.stringify({
      remote: work,
      runs: `${base}/runs`,
      dashboard: base,
      freeGb: 0,
      askSeconds: 0,
      healthSeconds: 1,
      settleSeconds: 0
    })
  )
})

afterEach(() => {
  server.closeAllConnections()
  server.close()
  rmSync(root, { recursive: true, force: true })
})

it('installs a wording edit that passed, and leaves the bridge and the token map alone', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  await update()
  expect(live()).toEqual(at(next))
  expect(state().running).toBe(next)
  expect(read(join(home, 'run/group-state.json'))).toBe('{"chats":{}}')
  expect(calls()).not.toContain('bridge')
  expect(read(join(home, 'run/.env'))).toContain('AGENT_BOOKING=BK-9009')
})

it('does nothing for a change outside the agent', async () => {
  commit({ 'frontend/x.ts': '1' })
  await update()
  expect(calls()).toBe('')
})

// The four planted failures of the plan.
it.each<[string, () => void]>([
  ['its checks failed', () => commit({ 'agent/src/a.ts': 'bad' }, 'failure')],
  [
    'its checks failed and an unrelated commit passed after it',
    () => {
      commit({ 'agent/src/a.ts': 'bad' }, 'failure')
      commit({ 'docs/a.md': 'fine' })
    }
  ],
  [
    'its checks failed and a wording edit on top of it failed the full lane',
    () => {
      commit({ 'agent/src/a.ts': 'bad' }, 'failure')
      commit({ 'agent/prompts/mortar.md': 'Be warm.' }, 'failure')
    }
  ],
  ['it passed but is unhealthy once it is live', () => commit({ 'agent/BROKEN': 'live' })],
  ['it passed but its children do not come up in the switch', () => commit({ 'agent/BROKEN': 'switch' })]
])('keeps the version before when %s', async (_name, plant) => {
  plant()
  await update()
  await update()
  expect(live()).toEqual(at(first))
  expect(state().running).toBe(first)
})

it.each([
  ['the run is still going', null],
  ['the run was cancelled', 'cancelled']
])('waits while %s, then installs', async (_name, checks) => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' }, checks)
  await update()
  expect(live()).toEqual(at(first))
  report(next, 'success')
  await update()
  expect(live()).toEqual(at(next))
})

it('waits when GitHub does not answer', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  githubDown = true
  await update()
  expect(live()).toEqual(at(first))
})

it.each(['build', 'trial'])(
  'never touches the live bot when the %s fails, and gives up after three tries',
  async (stage) => {
    const next = commit({ 'agent/BROKEN': stage })
    await update()
    expect(state().refused?.[next]).toBeUndefined()
    await update()
    await update()
    expect(state().refused[next]).toBeTruthy()
    expect(live()).toEqual(at(first))
    expect(calls()).not.toContain('systemctl')
  },
  20_000
)

it('leaves a change of a stored format to a person', async () => {
  const next = commit({ 'agent/src/group/state.ts': 'new format' })
  await update()
  expect(state().refused[next]).toContain('a person installs it')
  expect(calls()).toBe('')
})

it('does nothing under HOLD, or while the live bot is not healthy', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  writeFileSync(join(home, 'HOLD'), '')
  await update()
  expect(calls()).toBe('')
  rmSync(join(home, 'HOLD'))
  writeFileSync(join(fake, 'bridge-down'), '')
  await update()
  expect(live()).toEqual(at(first))
  expect(calls()).not.toContain('systemctl')
  rmSync(join(fake, 'bridge-down'))
  await update()
  expect(live()).toEqual(at(next))
})

it('puts the version before back after a switch that was cut short, even under HOLD', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  const before = { image: at(first).children, app: join(home, 'releases', first.slice(0, 12)) }
  writeFileSync(
    join(home, 'updater/state.json'),
    JSON.stringify({ running: first, releases: [first], switching: { commit: next, before } })
  )
  writeFileSync(join(home, 'HOLD'), '')
  rmSync(join(fake, 'gateway'))
  writeFileSync(join(fake, 'children'), at(next).children)
  await update()
  expect(live()).toEqual(at(first))
})

it('keeps the last three versions', async () => {
  const all = [first]
  for (const text of ['1', '2', '3']) {
    all.push(commit({ 'agent/prompts/mortar.md': text }))
    await update()
  }
  expect(state().releases).toEqual(all.slice(1))
  expect(existsSync(join(home, 'releases', first.slice(0, 12)))).toBe(false)
  expect(live()).toEqual(at(all[3] as string))
}, 20_000)

it('listens only to the newest run of a push to main', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' }, 'failure')
  report(next, 'success', 'pull_request')
  report(next, 'success', 'push', 'other')
  await update()
  expect(live()).toEqual(at(first))
  report(next, 'success')
  report(next, 'failure')
  await update()
  expect(live()).toEqual(at(first))
})

it('asks again before the switch, because a rerun can fail during the build', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  onAsk = () => {
    onAsk = undefined
    setTimeout(() => report(next, 'failure'), 0)
  }
  await update()
  expect(calls()).toContain('docker build')
  expect(live()).toEqual(at(first))
  expect(calls()).not.toContain('systemctl')
})

it('keeps trying to put the version before back until it is up', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  const release = join(home, 'releases', at(first).gateway)
  const switching = { commit: next, before: { image: at(first).children, app: release } }
  writeFileSync(join(home, 'updater/state.json'), JSON.stringify({ running: first, releases: [first], switching }))
  rmSync(join(fake, 'gateway'))
  writeFileSync(join(fake, 'compose-down'), '')
  writeFileSync(join(release, 'BROKEN'), 'live')
  await update()
  expect(state().switching).toBeTruthy()
  // The gateway is started even so, for the group whose child is up.
  expect(live().gateway).toBe(at(first).gateway)
  rmSync(join(fake, 'compose-down'))
  rmSync(join(release, 'BROKEN'))
  await update()
  expect(state().switching).toBeUndefined()
  expect(live()).toEqual(at(first))
}, 20_000)

it('never starts the refused gateway when going back fails halfway, and tries again', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  await update()
  const before = { image: at(first).children, app: join(home, 'releases', at(first).gateway) }
  writeFileSync(
    join(home, 'updater/state.json'),
    JSON.stringify({ ...state(), running: first, switching: { commit: next, before } })
  )
  // Going back stops before it can change the folder.
  const env = read(join(home, 'run/.env'))
  writeFileSync(join(home, 'run/.env'), 'AGENT_BOOKING=BK-9009\n')
  await update()
  expect(live().gateway).toBe('stopped')
  expect(state().switching).toBeTruthy()
  expect(existsSync(join(home, 'releases', at(next).gateway))).toBe(true)
  writeFileSync(join(home, 'run/.env'), `${env}\n`)
  await update()
  expect(live()).toEqual(at(first))
  expect(state().switching).toBeUndefined()
}, 20_000)

it.each([
  ['missing', ''],
  ['there twice', 'AGENT_IMAGE=a\nAGENT_IMAGE=b\n'],
  ['there twice, once empty', 'AGENT_IMAGE=\nAGENT_IMAGE=b\n'],
  ['in quotes', 'AGENT_IMAGE="mortar-agent:local"\n'],
  ['blank', 'AGENT_IMAGE= \n']
])('changes nothing when the image line is %s, so Compose cannot pick another image', async (_name, lines) => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  writeFileSync(join(home, 'run/.env'), `${lines}AGENT_BOOKING=BK-9009\n`)
  await update()
  expect(live()).toEqual(at(first))
  expect(calls()).not.toContain('systemctl')
})

it('keeps the version before after two bad versions and a good one', async () => {
  commit({ 'agent/BROKEN': 'live' })
  await update()
  commit({ 'agent/BROKEN': 'switch' })
  await update()
  rmSync(join(work, 'agent/BROKEN'))
  const good = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  await update()
  expect(live()).toEqual(at(good))
  expect(state().releases).toEqual([first, good])
  expect(existsSync(join(home, 'releases', at(first).gateway))).toBe(true)
}, 20_000)
