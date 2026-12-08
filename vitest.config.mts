import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    passWithNoTests: true,
    maxWorkers: process.env['CI'] ? '100%' : '50%',
    include: ['scripts/*.test.ts'],
    exclude: [...configDefaults.exclude, 'scripts/demo/**']
  }
})
