import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: '/Doc_Edit_By_AI/',
  plugins: [react(), tailwindcss()],
});
