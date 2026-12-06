import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ base: '/streamnova-website/', plugins: [react()], server: { port: 5173, strictPort: true } });
