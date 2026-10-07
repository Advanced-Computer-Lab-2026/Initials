import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Forward /api calls to the Express server, so no CORS setup is needed.
    // Change the port if server/.env uses something other than 5000.
    proxy: {
      '/api': 'http://127.0.0.1:5000',
    },
  },
})
