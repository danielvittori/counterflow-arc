import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 30000,
  use: { baseURL: 'http://127.0.0.1:5020', viewport: { width: 1280, height: 800 } },
  webServer: {
    command: 'npm run preview -- --port 5020 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:5020',
    reuseExistingServer: false,
  },
})
