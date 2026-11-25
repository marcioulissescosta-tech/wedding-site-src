import { fileURLToPath } from 'node:url'
import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

process.env.X_LOCAL_OBSERVABILITY = 'false'

export default defineConfig(({ mode }) => ({
  root: fileURLToPath(new URL('./admin/', import.meta.url)),
  plugins: [react(), cloudflare({ configPath: fileURLToPath(new URL('./admin/wrangler.jsonc', import.meta.url)),
    ...(mode === 'demo-local' ? { remoteBindings: false, tunnel: false } : {}),
  })],
}))
