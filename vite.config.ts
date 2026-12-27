import { defineConfig, loadEnv, type Plugin, type Connect } from 'vite'
import react from '@vitejs/plugin-react'
import market from './api/market.mjs'

function mount({ middlewares }: { middlewares: Connect.Server }) {
  middlewares.use('/api/market', (req, res) => {
    market(req, res).catch(() => {
      res.statusCode = 503
      res.end('{}')
    })
  })
}
const api: Plugin = { name: 'counterflow-markets', configureServer: mount, configurePreviewServer: mount }
export default defineConfig(({ mode }) => {
  const local = loadEnv(mode, process.cwd(), 'CIRCLE_')
  if (local.CIRCLE_API_KEY) process.env.CIRCLE_API_KEY = local.CIRCLE_API_KEY
  if (local.CIRCLE_MAINNET_API_KEY) process.env.CIRCLE_MAINNET_API_KEY = local.CIRCLE_MAINNET_API_KEY
  return {
    plugins: [react(), api],
    server: { fs: { deny: ['.env', '.env.*', '**/.git/**', '**/.local/**', '**/*.pem', '**/*.key'] } },
  }
})
