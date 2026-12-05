import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['test/**/*.test.ts', 'eval/**/*.test.ts', 'server/**/*.test.ts'], testTimeout: 600000, hookTimeout: 600000 } })
