import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [react()],
    define: {
      // Compile-time constant: with VITE_DEMO unset, `if (__DEMO__)` branches and their dynamic
      // imports are removed from the production bundle (no demo code ships).
      __DEMO__: JSON.stringify(env.VITE_DEMO === 'true'),
    },
  }
})
