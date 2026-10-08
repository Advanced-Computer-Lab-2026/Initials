import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        workflow: resolve(import.meta.dirname, 'student-workflow.html'),
        search: resolve(import.meta.dirname, 'student-search.html'),
        details: resolve(import.meta.dirname, 'student-details.html'),
      },
    },
  },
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
