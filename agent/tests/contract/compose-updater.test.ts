import { execFileSync, spawn } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

// The real compose updater and real git, with stand-ins for Docker, GitHub and the gateway dashboard.

const SCRIPT = resolve('deploy/updater/compose-update.mjs')
const TOKEN = 'a'.repeat(64)
const SECRET_VALUE = 'sk-live-super-secret-value-999'
const SECRET_PHONE = '1234567890'
const SECRET_JID = '1234567890@s.whatsapp.net'
const SECRET_MSG = 'private buyer message text'
const LIVE_PROJECT = 'mortar-live-test'
const TRIAL_PROJECT = 'mortar-trial-test'
const BASE_COMPOSE = `x-hardened: &hardened
  restart: unless-stopped
  read_only: true

services:
  net:
    <<: *hardened
    image: \${BRIDGE_IMAGE:-mortar-bridge:local}
    command: ['sleep', 'infinity']

  bridge:
    <<: *hardened
    image: \${BRIDGE_IMAGE:-mortar-bridge:local}
    network_mode: 'service:net'

  external:
    <<: *hardened
    image: \${AGENT_IMAGE:-mortar-agent:local}
    environment:
      AGENT_SCOPE: external

  internal:
    <<: *hardened
    image: \${AGENT_IMAGE:-mortar-agent:local}
    environment:
      AGENT_SCOPE: internal

  gateway:
    <<: *hardened
    image: \${AGENT_IMAGE:-mortar-agent:local}
    command: ['node', 'dist/src/group/main.js']

networks:
  front:
  external:
  internal:

volumes:
  session:
  gateway-data:
  external-data:
  internal-data:
`

const DOCKER = `#!/bin/bash
set -e
echo "docker $*" >> "$FAKE/calls"
arg() { local want=$1; shift; while [ $# -gt 0 ]; do [ "$1" = "$want" ] && { echo "$2"; return; }; shift; done; }
has_flag() { local want=$1; shift; for a in "$@"; do [ "$a" = "$want" ] && return 0; done; return 1; }
broken() { local img="$1" stage="$2"; [ -f "$FAKE/images/$img/BROKEN" ] && grep -qs "$stage" "$FAKE/images/$img/BROKEN"; }
maybe_kill() {
  local marker="$FAKE/kill-$1"
  if [ -e "$marker" ]; then
    rm -f "$marker"
    kill -9 "$PPID"
    sleep 5
  fi
}

case "$1" in
  container|network|volume)
    label="label=com.docker.compose.project=$TRIAL_PROJECT"
    if [ "$2" = ls ]; then
      [[ "$*" == *"$label"* ]] || { echo "LIVE DOWN FORBIDDEN" >> "$FAKE/calls"; exit 99; }
      if [ "$1" = container ]; then for f in "$FAKE"/trial-img-*; do [ -e "$f" ] && echo "trial-\${f##*-}"; done; fi
      if [ "$1" = volume ] && [ -e "$FAKE/trial-volume" ]; then echo trial-volume; fi
      exit 0
    fi
    [[ "\${@: -1}" == trial-* ]] || { echo "LIVE DOWN FORBIDDEN" >> "$FAKE/calls"; exit 99; }
    if [ "$1" = container ]; then rm -f "$FAKE"/trial-img-*; echo down >> "$FAKE/trial-down"; fi
    if [ "$1" = volume ] && [ ! -e "$FAKE/trial-stuck" ]; then rm -f "$FAKE/trial-volume"; fi
    ;;
  run)
    [[ "$*" == *"--network none --read-only --volume mortar-live-test_gateway-data:/config:ro"* ]] || exit 1
    for a in "$@"; do [ -e "$FAKE/images/$a" ] && broken "$a" stored && exit 1; done
    exit 0
    ;;
  build)
    tag=$(arg --tag "$@")
    sha=""
    prev=""
    for a in "$@"; do
      if [ "$prev" = "--build-arg" ] && [[ "$a" == AIRA_BUILD_SHA=* ]]; then sha="\${a#AIRA_BUILD_SHA=}"; fi
      prev="$a"
    done
    from="\${@: -1}"
    mkdir -p "$FAKE/images"
    rm -rf "$FAKE/images/$tag"
    if [ -f "$from/BROKEN" ] && grep -qs build "$from/BROKEN"; then
      echo "$SECRET_VALUE $SECRET_PHONE $SECRET_JID $SECRET_MSG" >&2
      exit 1
    fi
    cp -r "$from" "$FAKE/images/$tag"
    printf '%s' "$sha" > "$FAKE/images/$tag/SHA"
    ;;
  images)
    [ -e "$FAKE/images/$3" ] && echo "img-$3" || true
    ;;
  rmi)
    if [ -e "$FAKE/in-goback" ]; then maybe_kill goback-rmi; fi
    rm -rf "$FAKE/images/$2"
    ;;
  inspect)
    id="\${@: -1}"
    if [[ "$id" == trial-* ]]; then
      svc="\${id#trial-}"
      img=$(cat "$FAKE/trial-img-$svc")
      health="healthy"
      broken "$img" trial && health="unhealthy"
      printf 'cid-%s\\t2026-01-01T00:00:00Z\\t%s\\trunning\\t%s\\n' "$id" "$img" "$health"
      exit 0
    fi
    if [ "$id" = "cid-bridge" ]; then
      bid=$(cat "$FAKE/bridge-id")
      bstart=$(cat "$FAKE/bridge-start")
      printf '%s\\t%s\\tmortar-bridge:local\\trunning\\thealthy\\n' "$bid" "$bstart"
      exit 0
    fi
    svc="\${id#cid-}"
    img=$(cat "$FAKE/svc-$svc")
    if [ -e "$FAKE/in-goback" ]; then
      maybe_kill goback-inspect
    elif [ -e "$FAKE/switched-once" ]; then
      maybe_kill switch-inspect
    fi
    health="healthy"
    broken "$img" live && health="unhealthy"
    if [ -f "$FAKE/unhealthy-$svc" ]; then health="unhealthy"; fi
    printf '%s\\t2026-01-01T00:00:00Z\\t%s\\trunning\\t%s\\n' "$id" "$img" "$health"
    ;;
  exec)
    id="$2"
    shift 2
    if [[ "$id" == trial-* ]]; then
      svc="\${id#trial-}"
      img=$(cat "$FAKE/trial-img-$svc")
      if [ "$1" = "node" ]; then
        if broken "$img" trial-sha; then echo "wrong-sha"; else cat "$FAKE/images/$img/SHA"; fi
      else
        if broken "$img" trial-prompt; then
          echo "0000000000000000000000000000000000000000000000000000000000000000  $2"
        else
          cd "$FAKE/images/$img" && sha256sum "$2"
        fi
      fi
      exit 0
    fi
    svc="\${id#cid-}"
    img=$(cat "$FAKE/svc-$svc")
    if broken "$img" bad-sha; then echo "wrong-sha"; else cat "$FAKE/images/$img/SHA"; fi
    ;;
  compose)
    proj=$(arg --project-name "$@")
    file=$(arg --file "$@")
    envfile=$(arg --env-file "$@" || true)
    cmd=""
    rest=()
    i=1
    while [ $i -le $# ]; do
      cur="\${!i}"
      case "$cur" in
        --project-name|--file|--env-file) i=$((i + 2)); continue ;;
        compose) i=$((i + 1)); continue ;;
        *) rest+=("$cur"); i=$((i + 1)) ;;
      esac
    done
    cmd="\${rest[0]}"
    if [ "$proj" = "$TRIAL_PROJECT" ]; then
      case "$cmd" in
        up)
          cp "$file" "$FAKE/last-trial.compose.yml"
          touch "$FAKE/trial-volume"
          maybe_kill trial-up
          for svc in external internal gateway; do
            img=$(awk "/^  $svc:/{flag=1} flag && /image:/{print \\$2; exit}" "$file")
            echo "$img" > "$FAKE/trial-img-$svc"
            if broken "$img" trial-start; then exit 1; fi
          done
          ;;
        ps)
          svc="\${rest[\${#rest[@]}-1]}"
          [ -e "$FAKE/trial-img-$svc" ] && echo "trial-$svc" || true
          ;;
      esac
      exit 0
    fi
    case "$cmd" in
      ps)
        svc="\${rest[\${#rest[@]}-1]}"
        echo "cid-$svc"
        ;;
      down)
        echo "LIVE DOWN FORBIDDEN" >> "$FAKE/calls"
        exit 99
        ;;
      up)
        if ! has_flag --no-deps "\${rest[@]}"; then
          echo "MISSING --no-deps" >> "$FAKE/calls"
          exit 98
        fi
        echo "LIVE UP" >> "$FAKE/calls"
        # Capture whether this call is a rollback (when switching already started).
        if [ -e "$FAKE/switched-once" ]; then
          touch "$FAKE/in-goback"
          maybe_kill goback-up
        else
          touch "$FAKE/switched-once"
          maybe_kill switch-up
        fi
        [ -e "$FAKE/compose-down" ] && exit 1
        img=$(sed -n 's/^AGENT_IMAGE=//p' "$envfile")
        for svc in "\${rest[@]}"; do
          case "$svc" in
            gateway|external|internal)
              echo "$img" > "$FAKE/svc-$svc"
              ;;
            bridge|net)
              echo "TOUCHED $svc" >> "$FAKE/calls"
              exit 97
              ;;
          esac
        done
        if broken "$img" switch; then exit 1; fi
        if [ -e "$FAKE/plant-bridge-id" ] && [ ! -e "$FAKE/in-goback" ]; then
          echo "bridge-id-changed" > "$FAKE/bridge-id"
        fi
        if [ -e "$FAKE/plant-bridge-start" ] && [ ! -e "$FAKE/in-goback" ]; then
          echo "2026-01-02T00:00:00Z" > "$FAKE/bridge-start"
        fi
        if [ -e "$FAKE/plant-phone-drop" ] && [ ! -e "$FAKE/in-goback" ]; then
          echo "disconnected" > "$FAKE/phone-state"
        fi
        if [ -e "$FAKE/plant-link-change" ] && [ ! -e "$FAKE/in-goback" ]; then
          echo "disconnected" > "$FAKE/phone-state"
        fi
        ;;
    esac
    ;;
esac
`

let root: string
let home: string
let fake: string
let work: string
let composeFile: string
let server: Server
let runs: { head_sha: string; event: string; branch: string; status: string; conclusion: string | null }[]
let githubStatus: number
let githubDown: boolean
let onAsk: (() => void) | undefined

const git = (...args: string[]) => execFileSync('git', args, { cwd: work, encoding: 'utf8' }).trim()
const read = (file: string) => readFileSync(file, 'utf8').trim()
const state = () => JSON.parse(read(join(home, 'updater/state.json')))
const calls = () => (existsSync(join(fake, 'calls')) ? read(join(fake, 'calls')) : '')
const logText = () => (existsSync(join(home, 'updater/update.log')) ? read(join(home, 'updater/update.log')) : '')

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
  const env = {
    PATH: `${join(root, 'bin')}:${process.env['PATH']}`,
    HOME: root,
    MORTAR_AGENT_HOME: home,
    FAKE: fake,
    TRIAL_PROJECT,
    SECRET_VALUE,
    SECRET_PHONE,
    SECRET_JID,
    SECRET_MSG
  }
  const child = spawn(process.execPath, [SCRIPT], { env, stdio: 'ignore' })
  return new Promise((done) => child.on('close', done))
}

const imageOf = (sha: string) => `mortar-agent:${sha.slice(0, 12)}`
const live = () => ({
  gateway: read(join(fake, 'svc-gateway')),
  external: read(join(fake, 'svc-external')),
  internal: read(join(fake, 'svc-internal'))
})
const allAt = (sha: string) => {
  const img = imageOf(sha)
  return { gateway: img, external: img, internal: img }
}
const seedImage = (sha: string) => {
  const dir = join(fake, 'images', imageOf(sha))
  mkdirSync(dir, { recursive: true })
  execFileSync('cp', ['-r', join(work, 'agent/.'), dir])
  writeFileSync(join(dir, 'SHA'), sha)
}

let first: string

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'compose-updater-')))
  home = join(root, 'mortar-agent')
  fake = join(root, 'fake')
  work = join(root, 'work')
  composeFile = join(home, 'updater/mortar.compose.yml')
  runs = []
  githubStatus = 200
  githubDown = false
  onAsk = undefined
  for (const dir of [fake, work, join(root, 'bin'), join(home, 'updater')]) mkdirSync(dir, { recursive: true })
  writeFileSync(join(root, 'bin/docker'), DOCKER)
  chmodSync(join(root, 'bin/docker'), 0o755)

  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'test@example.com')
  git('config', 'user.name', 'Test')
  git('config', 'core.hooksPath', '/dev/null')
  first = commit({
    'agent/package.json': '{"type":"module"}',
    'agent/config.yml': "hostDataDir: ''\n",
    'agent/deploy/Dockerfile': 'FROM scratch\n',
    'agent/deploy/bridge.Dockerfile': 'FROM scratch\n',
    'agent/deploy/mortar.compose.yml': BASE_COMPOSE,
    'agent/deploy/updater/compose-update.mjs': '// v1\n',
    'agent/bridge/server.js': '// bridge v1\n',
    'agent/src/group/config.ts': 'export const v = 1\n',
    'agent/src/group/state.ts': 'export const v = 1\n',
    'agent/prompts/mortar.md': 'Be kind.',
    'agent/prompts/mortar-external.md': 'Papers only.',
    'agent/prompts/mortar-internal.md': 'Staff.'
  })

  server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://x')
    if (url.pathname === '/runs') {
      if (githubDown) {
        response.destroy()
        return
      }
      response.statusCode = githubStatus
      if (githubStatus !== 200) return response.end('{}')
      const asked = runs.filter((run) =>
        (['head_sha', 'event', 'branch'] as const).every((key) => [null, run[key]].includes(url.searchParams.get(key)))
      )
      onAsk?.()
      return response.end(JSON.stringify({ workflow_runs: asked }))
    }
    if (request.headers['x-tolongai-token'] !== TOKEN) {
      response.statusCode = 401
      return response.end('{}')
    }
    if (url.pathname === '/api/phone') {
      return response.end(JSON.stringify({ state: read(join(fake, 'phone-state')) }))
    }
    if (url.pathname === '/api/gateway/groups') {
      const img = read(join(fake, 'svc-gateway'))
      const broken = existsSync(join(fake, 'images', img, 'BROKEN')) && read(join(fake, 'images', img, 'BROKEN'))
      if (broken === 'missing-group') {
        return response.end(
          JSON.stringify({ groups: [{ scope: 'external' }, { scope: 'internal', needsGroup: true }] })
        )
      }
      return response.end(JSON.stringify({ groups: [{ scope: 'external' }, { scope: 'internal' }] }))
    }
    if (url.pathname === '/api/gateway/services') {
      const img = read(join(fake, 'svc-gateway'))
      const broken = existsSync(join(fake, 'images', img, 'BROKEN')) && read(join(fake, 'images', img, 'BROKEN'))
      const ext = broken === 'service-down' ? 'down' : 'active'
      return response.end(
        JSON.stringify({
          services: {
            gateway: 'active',
            'WhatsApp bridge': 'active',
            'external child': ext,
            'internal child': 'active'
          }
        })
      )
    }
    response.statusCode = 404
    response.end('{}')
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  seedImage(first)
  for (const svc of ['gateway', 'external', 'internal']) writeFileSync(join(fake, `svc-${svc}`), imageOf(first))
  writeFileSync(join(fake, 'bridge-id'), 'bridge-id-1')
  writeFileSync(join(fake, 'bridge-start'), '2026-01-01T00:00:00Z')
  writeFileSync(join(fake, 'phone-state'), 'connected')
  writeFileSync(join(home, 'volume-marker'), 'current-volume-data')
  writeFileSync(composeFile, BASE_COMPOSE)
  writeFileSync(join(home, 'compose.env'), `AGENT_IMAGE=${imageOf(first)}\nAGENT_BOOKING=BK-9009\n`)
  writeFileSync(join(home, 'gateway.env'), `OWNER_TOKEN=${TOKEN}\n`)
  writeFileSync(join(home, 'config.yml'), "hostDataDir: ''\n")
  writeFileSync(join(home, 'updater/state.json'), JSON.stringify({ running: first, releases: [first] }))
  writeFileSync(
    join(home, 'updater/settings.json'),
    JSON.stringify({
      remote: work,
      runs: `${base}/runs`,
      dashboard: base,
      project: LIVE_PROJECT,
      trial: TRIAL_PROJECT,
      composeFile,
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

it('installs a wording edit that passed, recreates only the three services with --no-deps, and leaves bridge untouched', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  const code = await update()
  expect(code).toBe(0)
  expect(live()).toEqual(allAt(next))
  expect(state().running).toBe(next)
  expect(read(join(home, 'compose.env'))).toContain(`AGENT_IMAGE=${imageOf(next)}`)
  expect(read(join(home, 'compose.env'))).toContain('AGENT_BOOKING=BK-9009')
  expect(read(join(home, 'volume-marker'))).toBe('current-volume-data')
  const callLog = calls()
  expect(callLog).toContain('--no-deps')
  expect(callLog).not.toContain('TOUCHED bridge')
  expect(callLog).not.toContain('TOUCHED net')
  expect(callLog).not.toContain('LIVE DOWN FORBIDDEN')
  expect(existsSync(join(fake, 'trial-down'))).toBe(true)
  const trialCompose = read(join(fake, 'last-trial.compose.yml'))
  expect(trialCompose).toContain('internal: true')
  expect(trialCompose).not.toContain('ports:')
  expect(trialCompose).not.toContain('bridge:')
  expect(trialCompose).not.toContain(home)
})

it('does nothing for a commit outside agent/', async () => {
  commit({ 'frontend/x.ts': '1' })
  await update()
  expect(calls()).toBe('')
})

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
  ]
])('keeps the version before when %s', async (_name, plant) => {
  plant()
  await update()
  await update()
  expect(live()).toEqual(allAt(first))
  expect(state().running).toBe(first)
  expect(calls()).not.toContain('docker build')
})

it.each([
  ['the run is missing', undefined],
  ['the run is still going', null],
  ['the run was cancelled', 'cancelled']
])('waits while %s, then installs on success', async (_name, checks) => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' }, checks === undefined ? 'success' : checks)
  if (checks === undefined) runs = []
  await update()
  expect(live()).toEqual(allAt(first))
  report(next, 'success')
  await update()
  expect(live()).toEqual(allAt(next))
})

it('waits when GitHub rate-limits or is unreachable', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  githubStatus = 429
  await update()
  expect(live()).toEqual(allAt(first))
  githubStatus = 200
  githubDown = true
  await update()
  expect(live()).toEqual(allAt(first))
})

it('listens only to the newest run of a push to main and re-checks before switching', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' }, 'failure')
  report(next, 'success', 'pull_request')
  report(next, 'success', 'push', 'other')
  await update()
  expect(live()).toEqual(allAt(first))
  report(next, 'success')
  report(next, 'failure')
  await update()
  expect(live()).toEqual(allAt(first))

  const next2 = commit({ 'agent/prompts/mortar.md': 'Be kinder.' })
  onAsk = () => {
    onAsk = undefined
    setTimeout(() => report(next2, 'failure'), 0)
  }
  await update()
  expect(calls()).toContain('docker build')
  expect(live()).toEqual(allAt(first))
})

it('stops everything under HOLD', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  writeFileSync(join(home, 'HOLD'), '')
  await update()
  expect(calls()).toBe('')
})

it.each<[string, Record<string, string>]>([
  ['a stored format', { 'agent/src/group/state.ts': 'export const v = 2\n' }],
  ['agent/bridge/', { 'agent/bridge/server.js': '// bridge v2\n' }],
  ['deploy/bridge.Dockerfile', { 'agent/deploy/bridge.Dockerfile': 'FROM node:24\n' }],
  ['the updater itself', { 'agent/deploy/updater/compose-update.mjs': '// v2\n' }],
  [
    'the net service in Compose',
    { 'agent/deploy/mortar.compose.yml': BASE_COMPOSE.replace("['sleep', 'infinity']", "['sleep', '999']") }
  ],
  [
    'the bridge service in Compose',
    {
      'agent/deploy/mortar.compose.yml': BASE_COMPOSE.replace("network_mode: 'service:net'", "network_mode: 'none'")
    }
  ],
  [
    'the shared x-hardened anchor in Compose',
    { 'agent/deploy/mortar.compose.yml': BASE_COMPOSE.replace('restart: unless-stopped', 'restart: always') }
  ]
])('refuses a commit changing %s and never tries it again', async (_name, files) => {
  const next = commit(files)
  await update()
  expect(state().refused[next]).toContain('a person installs it')
  expect(calls()).toBe('')
  await update()
  expect(calls()).toBe('')
})

it('allows a Compose change only to gateway, and rolls back to the old Compose file on failure', async () => {
  const updatedCompose = BASE_COMPOSE.replace(
    "command: ['node', 'dist/src/group/main.js']",
    "command: ['node', 'dist/src/group/main.js']\n    mem_limit: 512m"
  )
  const next = commit({ 'agent/deploy/mortar.compose.yml': updatedCompose, 'agent/BROKEN': 'live' })
  await update()
  expect(live()).toEqual(allAt(first))
  expect(state().refused[next]).toBeTruthy()
  expect(read(composeFile)).toBe(BASE_COMPOSE.trim())
  expect(read(join(home, 'volume-marker'))).toBe('current-volume-data')
})

it.each(['build', 'trial-start', 'trial', 'trial-sha', 'trial-prompt', 'stored'])(
  'never switches when %s fails, tears down trial, and refuses after three tries',
  async (stage) => {
    const next = commit({ 'agent/BROKEN': stage })
    await update()
    expect(state().refused?.[next]).toBeUndefined()
    await update()
    await update()
    expect(state().refused[next]).toBeTruthy()
    expect(live()).toEqual(allAt(first))
    if (stage !== 'build') expect(existsSync(join(fake, 'trial-down'))).toBe(true)
    expect(logText()).not.toContain(SECRET_VALUE)
    expect(logText()).not.toContain(SECRET_PHONE)
    expect(logText()).not.toContain(SECRET_JID)
    expect(logText()).not.toContain(SECRET_MSG)
  },
  20_000
)

it.each<[string, Record<string, string>, string]>([
  ['a service is unhealthy after switch', { 'agent/BROKEN': 'live' }, ''],
  ['compose up fails during switch', { 'agent/BROKEN': 'switch' }, ''],
  ['running commit is wrong after switch', { 'agent/BROKEN': 'bad-sha' }, ''],
  ['both groups are not configured after switch', { 'agent/BROKEN': 'missing-group' }, ''],
  ['service reports down after switch', { 'agent/BROKEN': 'service-down' }, ''],
  ['bridge container id changed', { 'agent/prompts/mortar.md': 'Be warm.' }, 'plant-bridge-id'],
  ['bridge start time changed', { 'agent/prompts/mortar.md': 'Be warm.' }, 'plant-bridge-start'],
  ['phone disconnected after switch', { 'agent/prompts/mortar.md': 'Be warm.' }, 'plant-phone-drop']
])('rolls back when %s', async (_name, files, flag) => {
  if (flag) writeFileSync(join(fake, flag), '')
  const next = commit(files)
  await update()
  expect(live()).toEqual(allAt(first))
  expect(state().running).toBe(first)
  expect(state().refused[next]).toBeTruthy()
  expect(state().switching).toBeUndefined()
  expect(read(join(home, 'volume-marker'))).toBe('current-volume-data')
})

it('rolls back when bridge link state changed from not_linked to disconnected', async () => {
  writeFileSync(join(fake, 'phone-state'), 'not_linked')
  writeFileSync(join(fake, 'plant-link-change'), '')
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  await update()
  expect(live()).toEqual(allAt(first))
  expect(state().refused[next]).toContain('bridge link state changed')
})

it('recovers from a kill after journal write before compose.env changes, even under HOLD', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  seedImage(next)
  const beforeCompose = join(home, 'updater/compose', `${first.slice(0, 12)}.yml`)
  mkdirSync(join(home, 'updater/compose'), { recursive: true })
  writeFileSync(beforeCompose, BASE_COMPOSE)
  writeFileSync(composeFile, `${BASE_COMPOSE}\n# modified\n`)
  writeFileSync(join(home, 'HOLD'), '')
  writeFileSync(
    join(home, 'updater/state.json'),
    JSON.stringify({
      running: first,
      releases: [first],
      switching: {
        commit: next,
        before: {
          commit: first,
          image: imageOf(first),
          composeFile: beforeCompose,
          bridge: { id: 'bridge-id-1', startedAt: '2026-01-01T00:00:00Z', linkState: 'connected' }
        },
        composeTarget: composeFile
      }
    })
  )
  await update()
  expect(live()).toEqual(allAt(first))
  expect(read(composeFile)).toBe(BASE_COMPOSE.trim())
  expect(state().switching).toBeUndefined()
  expect(state().refused[next]).toBeTruthy()
})

it('recovers from a kill after compose.env changed before compose up', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  seedImage(next)
  const beforeCompose = join(home, 'updater/compose', `${first.slice(0, 12)}.yml`)
  mkdirSync(join(home, 'updater/compose'), { recursive: true })
  writeFileSync(beforeCompose, BASE_COMPOSE)
  writeFileSync(join(home, 'compose.env'), `AGENT_IMAGE=${imageOf(next)}\nAGENT_BOOKING=BK-9009\n`)
  writeFileSync(
    join(home, 'updater/state.json'),
    JSON.stringify({
      running: first,
      releases: [first],
      switching: {
        commit: next,
        before: {
          commit: first,
          image: imageOf(first),
          composeFile: beforeCompose,
          bridge: { id: 'bridge-id-1', startedAt: '2026-01-01T00:00:00Z', linkState: 'connected' }
        }
      }
    })
  )
  await update()
  expect(live()).toEqual(allAt(first))
  expect(read(join(home, 'compose.env'))).toContain(`AGENT_IMAGE=${imageOf(first)}`)
  expect(state().switching).toBeUndefined()
  expect(state().refused[next]).toBeTruthy()
})

it.each(['switch-up', 'switch-inspect', 'goback-up', 'goback-inspect', 'goback-rmi'])(
  'recovers cleanly after a SIGKILL at %s',
  async (point) => {
    const next = commit(point.startsWith('goback-') ? { 'agent/BROKEN': 'live' } : { 'agent/prompts/mortar.md': 'w' })
    writeFileSync(join(fake, `kill-${point}`), '')
    const killed = await update()
    expect(killed).toBeNull()
    if (point !== 'goback-rmi') {
      expect(state().switching).toBeTruthy()
    }
    const recovered = await update()
    expect(recovered).toBe(0)
    expect(live()).toEqual(allAt(first))
    expect(state().switching).toBeUndefined()
    if (point.startsWith('switch-') || point.startsWith('goback-')) {
      expect(state().refused[next]).toBeTruthy()
    }
    expect(read(join(home, 'volume-marker'))).toBe('current-volume-data')
  },
  20_000
)

it('retries and reports a failed rollback on every run until it succeeds', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  const beforeCompose = join(home, 'updater/compose', `${first.slice(0, 12)}.yml`)
  mkdirSync(join(home, 'updater/compose'), { recursive: true })
  writeFileSync(beforeCompose, BASE_COMPOSE)
  writeFileSync(
    join(home, 'updater/state.json'),
    JSON.stringify({
      running: first,
      releases: [first],
      switching: {
        commit: next,
        before: {
          commit: first,
          image: imageOf(first),
          composeFile: beforeCompose,
          bridge: { id: 'bridge-id-1', startedAt: '2026-01-01T00:00:00Z', linkState: 'connected' }
        }
      }
    })
  )
  writeFileSync(join(fake, 'compose-down'), '')
  expect(await update()).toBe(1)
  expect(state().switching).toBeTruthy()
  expect(await update()).toBe(1)
  const failLines = logText()
    .split('\n')
    .filter((line) => line.includes('THE VERSION BEFORE IT IS NOT HEALTHY'))
  expect(failLines.length).toBe(2)

  rmSync(join(fake, 'compose-down'))
  expect(await update()).toBe(0)
  expect(state().switching).toBeUndefined()
  expect(live()).toEqual(allAt(first))
}, 20_000)

it('runs only one instance at a time, and a killed one leaves no lock behind', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  const holder = spawn('flock', [join(home, 'updater/lock'), 'sleep', '30'], { detached: true })
  await new Promise((done) => setTimeout(done, 300))
  expect(await update()).toBe(0)
  expect(calls()).toBe('')

  process.kill(-(holder.pid as number), 'SIGKILL')
  await new Promise((done) => holder.on('close', done))
  expect(await update()).toBe(0)
  expect(calls()).toContain('LIVE UP')
})

it('removes the trial that a killed run left, even under HOLD', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  writeFileSync(join(fake, 'kill-trial-up'), '')
  expect(await update()).toBeNull()
  expect(existsSync(join(fake, 'trial-volume'))).toBe(true)
  writeFileSync(join(home, 'HOLD'), '')
  // A name changed since then belongs to someone else: the stand-in for Docker refuses to list it.
  const file = join(home, 'updater/settings.json')
  writeFileSync(file, JSON.stringify({ ...JSON.parse(read(file)), trial: 'someone-else' }))
  await update()
  expect(existsSync(join(fake, 'trial-volume'))).toBe(false)
  expect(live()).toEqual(allAt(first))
})

it('never removes a project that has the name of the trial', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  writeFileSync(join(fake, 'trial-volume'), '')
  await update()
  expect(existsSync(join(fake, 'trial-volume'))).toBe(true)
  expect(calls()).not.toMatch(/docker (container|volume|network) rm/)
  expect(calls()).not.toContain('LIVE UP')
})

it('never overwrites a state file that it cannot read', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  const file = join(home, 'updater/state.json')
  writeFileSync(file, '{"switching":')
  expect(await update()).toBe(1)
  expect(read(file)).toBe('{"switching":')
})

it('never switches while a trial cannot be removed', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  writeFileSync(join(fake, 'trial-stuck'), '')
  await update()
  expect(calls()).not.toContain('LIVE UP')
})

it('refuses a trial with the name of the live project before it asks Docker anything', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  const file = join(home, 'updater/settings.json')
  writeFileSync(file, JSON.stringify({ ...JSON.parse(read(file)), trial: LIVE_PROJECT }))
  expect(await update()).toBe(1)
  expect(calls()).toBe('')
})

it('changes nothing when the live containers run another commit than the one on record', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  writeFileSync(join(fake, 'images', imageOf(first), 'SHA'), 'another')
  await update()
  expect(calls()).not.toContain('LIVE UP')
  expect(logText()).toContain('runs another commit')
})

it('changes nothing when the phone state cannot be read', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  writeFileSync(join(fake, 'phone-state'), '')
  await update()
  expect(calls()).not.toContain('LIVE UP')
  expect(logText()).toContain('bridge does not answer')
})

it.each([
  ['missing', ''],
  ['there twice', 'AGENT_IMAGE=a:1\nAGENT_IMAGE=b:2\n'],
  ['in quotes', 'AGENT_IMAGE="mortar-agent:local"\n'],
  ['blank', 'AGENT_IMAGE= \n']
])('changes nothing when AGENT_IMAGE in compose.env is %s', async (_name, lines) => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  writeFileSync(join(home, 'compose.env'), `${lines}AGENT_BOOKING=BK-9009\n`)
  await update()
  expect(live()).toEqual(allAt(first))
  expect(calls()).not.toContain('LIVE UP')
})

it('keeps the last three versions and never deletes the running image', async () => {
  const all = [first]
  for (const text of ['1', '2', '3']) {
    all.push(commit({ 'agent/prompts/mortar.md': text }))
    await update()
  }
  expect(state().releases).toEqual(all.slice(1))
  expect(existsSync(join(fake, 'images', imageOf(first)))).toBe(false)
  expect(live()).toEqual(allAt(all[3] as string))
}, 20_000)

it('stops when no running commit is recorded', async () => {
  commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  writeFileSync(join(home, 'updater/state.json'), JSON.stringify({ running: '', refused: {}, releases: [] }))
  await update()
  expect(calls()).toBe('')
  expect(logText()).toContain('no running commit is recorded')
})

it('keeps no secret, phone number, WhatsApp id, container id or message text in logs', async () => {
  const next = commit({ 'agent/prompts/mortar.md': 'Be warm.' })
  await update()
  const logs = logText()
  expect(logs).toContain(next.slice(0, 12))
  for (const forbidden of [TOKEN, SECRET_VALUE, SECRET_PHONE, SECRET_JID, SECRET_MSG, 'bridge-id-1', 'cid-gateway']) {
    expect(logs).not.toContain(forbidden)
  }
})
