import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    maxWorkers: process.env['CI'] ? '100%' : '50%',
    include: ['scripts/*.test.ts']
  }
})
