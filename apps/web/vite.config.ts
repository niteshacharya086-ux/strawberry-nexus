import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: process.env.NEXUS_BASE_PATH ?? (process.env.GITHUB_ACTIONS ? '/strawberry-nexus/' : '/'),
  plugins: [react(), tailwindcss()],
  test: { include: ['tests/**/*.test.{ts,tsx}'], environment: 'jsdom', setupFiles: ['./tests/setup.ts'], clearMocks: true },
})
