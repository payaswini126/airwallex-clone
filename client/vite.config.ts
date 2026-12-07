import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In dev, /api is proxied to the Express server (API_PORT, default 4000).
export default defineConfig({
  plugins: [react()],
  server: { port: Number(process.env.PORT) || 5173, proxy: { '/api': `http://localhost:${process.env.API_PORT || 4000}` } },
});
