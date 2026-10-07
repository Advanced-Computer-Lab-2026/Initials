import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3000,
    strictPort: true,
    // Uncomment once your Express server is running, so axios calls to /api/... reach it.
    // Change 5000 to your backend's port.
     proxy: {
      '/api': 'http://localhost:5000',
     },
  },
});
