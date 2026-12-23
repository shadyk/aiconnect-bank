import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The bank, the return page of a web sign in, and the second person's desk.
const PAGES = { main: 'index.html', callback: 'callback.html', approver: 'approver.html' };

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173, strictPort: true,
    // The host stays the page's own: the server checks requests and passkeys against it.
    proxy: { '/api': { target: process.env.BANK_API ?? 'http://localhost:8787', changeOrigin: false } },
  },
  build: { rollupOptions: { input: PAGES } },
});
