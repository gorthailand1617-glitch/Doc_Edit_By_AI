import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Relax CSP solely during local `vite` dev server (apply: 'serve') for React Fast Refresh
 * and Vite HMR WebSocket, leaving `dist/index.html` strictly locked down (`script-src 'self'`).
 */
function devCspPlugin() {
  return {
    name: 'dev-csp-relax',
    apply: 'serve',
    transformIndexHtml(html) {
      return html
        .replace("script-src 'self';", "script-src 'self' 'unsafe-inline';")
        .replace(
          'https://openrouter.ai;',
          'https://openrouter.ai ws://127.0.0.1:* ws://localhost:* http://127.0.0.1:* http://localhost:*;'
        );
    },
  };
}

export default defineConfig({
  base: '/Doc_Edit_By_AI/',
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  plugins: [react(), tailwindcss(), devCspPlugin()],
  worker: {
    format: 'es',
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
