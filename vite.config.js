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
      const relaxedScript = html.replace(
        "script-src 'self';",
        "script-src 'self' 'unsafe-inline';"
      );
      if (relaxedScript === html) {
        console.warn('[dev-csp-relax] Expected "script-src \'self\';" in index.html but found no match.');
      }
      const relaxedConnect = relaxedScript.replace(
        'https://openrouter.ai;',
        'https://openrouter.ai ws://127.0.0.1:* ws://localhost:* http://127.0.0.1:* http://localhost:*;'
      );
      if (relaxedConnect === relaxedScript) {
        console.warn('[dev-csp-relax] Expected "https://openrouter.ai;" in index.html but found no match.');
      }
      return relaxedConnect;
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/Doc_Edit_By_AI/',
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  plugins: [react(), tailwindcss(), devCspPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/pdfjs-dist')) return 'pdfjs';
          if (id.includes('node_modules/fflate')) return 'fflate';
          if (id.includes('node_modules/@fontsource')) return 'fonts';
        },
      },
    },
  },
  worker: {
    format: 'es',
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
