import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './pages-e2e',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:4175/strawberry-nexus/' },
  webServer: {
    command: 'pnpm preview --host 127.0.0.1 --port 4175 --strictPort',
    url: 'http://127.0.0.1:4175/strawberry-nexus/',
    reuseExistingServer: false,
    env: { NEXUS_BASE_PATH: '/strawberry-nexus/' },
    timeout: 30000,
  },
})
