import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const API = 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { target: 'esnext' },               // pdf.js usa recursos modernos
  optimizeDeps: { exclude: ['pdfjs-dist'] },
  server: {
    // Em desenvolvimento, o Vite repassa API, PDFs e WebSocket para o Express
    proxy: {
      '/api': API,
      '/pdf': API,
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
});
