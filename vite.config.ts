import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          // Bibliotecas grandes en archivos aparte: el navegador las guarda y no las vuelve a bajar cuando cambia la app.
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined
            if (id.includes('@aws-amplify/ui') ) return 'amplify-ui'
            if (id.includes('aws-amplify') || id.includes('@aws-amplify') || id.includes('@aws-crypto') || id.includes('@smithy')) return 'amplify'
            if (id.includes('sip.js')) return 'sip'
            if (id.includes('lamejs')) return 'mp3'
            if (/[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'react'
            return undefined
          },
        },
      },
    },
    define: {
      // Compile-time constant: with VITE_DEMO unset, `if (__DEMO__)` branches and their dynamic
      // imports are removed from the production bundle (no demo code ships).
      __DEMO__: JSON.stringify(env.VITE_DEMO === 'true'),
    },
  }
})
