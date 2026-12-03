import { fileURLToPath } from 'node:url'
import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Local traces can retain the original URL of a dynamic invitation link.
process.env.X_LOCAL_OBSERVABILITY = 'false'

export default defineConfig(({ mode }) => ({
  build: { assetsDir: 'site-assets', ...(mode === 'beta' ? { outDir: '.wrangler/beta-dist' } : {}) },
  plugins: [react(), tailwindcss(), cloudflare({
    ...(mode === 'beta' ? { configPath: fileURLToPath(new URL('./wrangler.beta.jsonc', import.meta.url)), remoteBindings: false, tunnel: false } : {}),
    ...(mode === 'messages-local' ? { config: { main: './scripts/messages-local-worker.ts' }, remoteBindings: false } : {}),
    ...(mode === 'demo-local' ? { config: { main: './scripts/demo/public-worker.ts' }, remoteBindings: false, tunnel: false } : {}),
    persistState: process.env.RSVP_TEST_STATE ? { path: process.env.RSVP_TEST_STATE } : true,
  })],
}))
