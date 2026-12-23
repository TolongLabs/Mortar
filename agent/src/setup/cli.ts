import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import {
  collectAnswers,
  DEFAULT_DASHBOARD_PORT,
  knownAnswersFrom,
  loadExistingSetup,
  type Prompter,
  renderSetupFiles,
  type SetupAnswers,
  validatePort,
  writeSetupFiles
} from './logic.js'

// Runs inside the mortar-agent image with only the config folder mounted and --network none.
// Never prints keys or ids. Non-interactive answers arrive on stdin as JSON, never via argv or env.

function getArg(args: string[], name: string, fallback: string): string {
  const index = args.indexOf(`--${name}`)
  return index !== -1 && args[index + 1] ? args[index + 1]! : fallback
}

function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin
    const stdout = process.stdout
    stdout.write(prompt)
    const wasRaw = stdin.isRaw
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    let value = ''
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.removeListener('data', onData)
          stdin.setRawMode(Boolean(wasRaw))
          stdin.pause()
          stdout.write('\n')
          resolve(value)
          return
        }
        if (ch === '\u0003') {
          stdin.removeListener('data', onData)
          stdin.setRawMode(Boolean(wasRaw))
          stdin.pause()
          stdout.write('\n')
          reject(new Error('Setup cancelled.'))
          return
        }
        if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1)
        } else {
          value += ch
        }
      }
    }
    stdin.on('data', onData)
  })
}

function createTerminalPrompter(): Prompter {
  return {
    async ask(prompt, opts) {
      if (opts?.secret) {
        if (!process.stdin.isTTY) throw new Error('Run setup in a terminal, so that the keys stay hidden.')
        return readHidden(prompt)
      }
      const rl = createInterface({ input: process.stdin, output: process.stdout })
      try {
        return await new Promise<string>((resolve) => rl.question(prompt, resolve))
      } finally {
        rl.close()
      }
    },
    say(line) {
      process.stdout.write(`${line}\n`)
    }
  }
}

interface StdinPayload {
  hostConfigDir?: string
  dashboardPort?: number | string
  agentImage?: string
  bridgeImage?: string
  MORTAR_URL?: string
  LLM_API_KEY?: string
  TYPESAFE_API_KEY?: string
  AGENT_BOOKING?: string
  AGENT_PROFILE?: string
}

async function readStdinJson(): Promise<StdinPayload> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer)
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  return JSON.parse(raw) as StdinPayload
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const configDir = getArg(args, 'config-dir', '/cfg')
  const templatePath = getArg(args, 'template', '/app/config.yml')
  const noninteractive = args.includes('--noninteractive')

  const metaArgHostDir = getArg(args, 'host-config-dir', configDir)
  const metaArgPort = getArg(args, 'dashboard-port', String(DEFAULT_DASHBOARD_PORT))
  const metaArgAgentImage = getArg(args, 'agent-image', 'mortar-agent:local')
  const metaArgBridgeImage = getArg(args, 'bridge-image', 'mortar-bridge:local')

  const payload = noninteractive ? await readStdinJson() : {}
  const existing = loadExistingSetup(configDir)
  const known = knownAnswersFrom(existing)
  const prompter: Prompter = noninteractive
    ? { ask: async () => '', say: (line) => process.stdout.write(`${line}\n`) }
    : createTerminalPrompter()

  const provided: Partial<Record<keyof SetupAnswers, string>> = {
    ...(payload.MORTAR_URL !== undefined ? { mortarUrl: payload.MORTAR_URL } : {}),
    ...(payload.LLM_API_KEY !== undefined ? { llmApiKey: payload.LLM_API_KEY } : {}),
    ...(payload.TYPESAFE_API_KEY !== undefined ? { typesafeApiKey: payload.TYPESAFE_API_KEY } : {}),
    ...(payload.AGENT_BOOKING !== undefined ? { booking: payload.AGENT_BOOKING } : {}),
    ...(payload.AGENT_PROFILE !== undefined ? { profile: payload.AGENT_PROFILE } : {})
  }

  const answers = await collectAnswers(known, prompter, provided, noninteractive)
  const template = existing.hasConfigYml ? undefined : readFileSync(templatePath, 'utf8')
  const files = renderSetupFiles(
    answers,
    existing,
    {
      hostConfigDir: payload.hostConfigDir || metaArgHostDir,
      dashboardPort: validatePort(payload.dashboardPort ?? metaArgPort),
      agentImage: payload.agentImage || metaArgAgentImage,
      bridgeImage: payload.bridgeImage || metaArgBridgeImage
    },
    template
  )
  writeSetupFiles(configDir, files)
  prompter.say('Config files are ready.')
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Setup failed.'}\n`)
  process.exit(1)
})
