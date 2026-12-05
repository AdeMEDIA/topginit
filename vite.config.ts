import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { resolveBackendConfig } from './src/lib/backendConfig.ts'

export default defineConfig(({ mode }) => {
  // loadEnv merges mode-specific files and existing VITE_ process variables;
  // process variables take precedence, matching the values Vite will bundle.
  const config = resolveBackendConfig(loadEnv(mode, __dirname, 'VITE_'))
  if (config.error) throw new Error('TopG configuration: ' + config.error)
  if (process.env.VERCEL_ENV === 'production' && !config.configured) {
    throw new Error('TopG configuration: set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Vercel Production before deploying.')
  }

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  }
})
