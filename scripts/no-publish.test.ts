import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// The WhatsApp agent began as another chatbot, whose workflows publish an image and deploy to a private host. No
// workflow here may do either: a stranger's pull request must never reach a private machine or a registry.
const FOLDER = join(import.meta.dirname, '../.github/workflows')

it.each(readdirSync(FOLDER))('%s publishes nothing and runs on no private host', (file) => {
  expect(readFileSync(join(FOLDER, file), 'utf8')).not.toMatch(
    /packages: write|self-hosted|docker push|type=registry,ref=[^\n]*mode=max|registry: ghcr\.io/
  )
})
