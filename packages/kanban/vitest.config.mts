import { workspaceSources } from '@hcengineering/platform-rig/profiles/ui/vite.mjs'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { mkdirSync } from 'fs'
import { defineConfig } from 'vitest/config'

const cpuProfileDir = process.env.KANBAN_CPU_PROFILE_DIR
if (cpuProfileDir) mkdirSync(cpuProfileDir, { recursive: true })

export default defineConfig({
  plugins: [workspaceSources(), svelte({ hot: false })],
  // Without the browser condition svelte resolves to its SSR runtime, where onMount never fires.
  resolve: { conditions: ['browser'] },
  test: {
    environment: 'jsdom',
    poolOptions: cpuProfileDir
      ? { forks: { execArgv: ['--cpu-prof', `--cpu-prof-dir=${cpuProfileDir}`] } }
      : undefined,
    setupFiles: ['src/__test__/setup.ts'],
    include: ['src/**/*.{test,spec}.ts'],
    coverage: {
      provider: 'v8',
      experimentalAstAwareRemapping: true,
      reporter: ['text-summary', 'json'],
      include: ['src/**/*.{ts,svelte}'],
      exclude: ['src/__test__/**']
    }
  }
})
