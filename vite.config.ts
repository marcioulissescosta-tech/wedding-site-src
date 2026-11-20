import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Local traces can retain the original URL of a dynamic invitation link.
process.env.X_LOCAL_OBSERVABILITY = 'false'

export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare({
    persistState: process.env.RSVP_TEST_STATE ? { path: process.env.RSVP_TEST_STATE } : true,
  })],
})
