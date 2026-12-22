import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// These workflows began as the reference chatbot's, which publish its image and deploy to its live host. This
// repository must do neither.
it.each(readdirSync('../.github/workflows'))('%s publishes nothing and runs on no private host', (file) => {
  const text = readFileSync(`../.github/workflows/${file}`, 'utf8')
  expect(text).not.toMatch(
    /packages: write|self-hosted|docker push|type=registry,ref=[^\n]*mode=max|registry: ghcr\.io/
  )
})
