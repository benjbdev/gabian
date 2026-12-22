import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 2000 }, worker: { format: 'es' }, server: { port: 5188, strictPort: true, host: '127.0.0.1' }, preview: { port: 5189, host: '127.0.0.1' } });
