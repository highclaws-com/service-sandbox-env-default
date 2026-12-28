import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // We expect most users to wait for the automatic reload. If someone
  // refreshes manually during a build, clearing dist/ can break that load.
  build: { emptyOutDir: false },
  // Relative asset URLs, so dist/ works wherever server.py serves it.
  base: './'
})
