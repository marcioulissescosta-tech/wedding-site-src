import { fileURLToPath } from 'node:url'
import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

process.env.X_LOCAL_OBSERVABILITY = 'false'

export default defineConfig(({ mode }) => ({
  root: fileURLToPath(new URL('./admin/', import.meta.url)),
  build: mode === 'beta' ? { outDir: '.wrangler/beta-dist' } : undefined,
  plugins: [react(), cloudflare({
    configPath: fileURLToPath(new URL(mode === 'beta' ? './admin/wrangler.beta.jsonc' : './admin/wrangler.jsonc', import.meta.url)),
    ...(mode === 'demo-local' || mode === 'beta' ? { remoteBindings: false, tunnel: false } : {}),
  })],
}))
