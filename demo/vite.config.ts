import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The demo is its own project: nothing here reads the extension's src/ or extension/ folders.
export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022' },
  server: { host: '127.0.0.1', port: 5180, strictPort: true },
  resolve: { dedupe: ['react', 'react-dom'] },
})
