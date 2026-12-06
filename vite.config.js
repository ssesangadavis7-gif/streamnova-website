import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Cloudflare serves the app from the domain root, not /streamnova-website/.
  base: '/',
  plugins: [react()],
  server: { port: 5173, strictPort: true }
});
