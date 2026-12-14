import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // One .env at the repo root serves every service and the web app.
  envDir: '..',
  server: { port: 5173, strictPort: true },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.tsx', 'test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    env: {
      VITE_KNOWLEDGE_API_BASE: '/api/knowledge',
      VITE_INBOX_API_BASE: '/api/inbox',
      VITE_SCOPING_API_BASE: '/api/scoping',
    },
  },
});
