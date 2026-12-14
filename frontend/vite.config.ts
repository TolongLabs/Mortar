import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname, '..'), '')
  return {
    plugins: [react(), tailwindcss()],
    envDir: path.resolve(__dirname, '..'),
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src')
      }
    },
    server: {
      port: parseInt(env.FRONTEND_PORT) || 5173,
      proxy: {
        '/api': `http://localhost:${env.PORT || 8787}`,
        // MCP sign-in lives outside /api; set MORTAR_PUBLIC_URL to the Vite address to use it in dev.
        '/oauth': `http://localhost:${env.PORT || 8787}`,
        '/.well-known': `http://localhost:${env.PORT || 8787}`
      }
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts']
    }
  }
})
