import { defineConfig } from '@playwright/test'

/** The demo page in a browser, and the language tables against mathspec's own examples, which `npm run mathspec` fetches. */
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  use: { baseURL: 'http://localhost:5174', actionTimeout: 10_000 },
  webServer: { command: 'npx vite demo --port 5174 --strictPort', url: 'http://localhost:5174', timeout: 60_000 },
})
