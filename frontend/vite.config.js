import { defineConfig } from 'vite';

const target = process.env.PLANNER_API_TARGET || 'http://localhost:8080';
const proxy = {
  '/api': { target, rewrite: (path) => path.replace(/^\/api(?=\/|$)/, '') },
};

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy },
});
