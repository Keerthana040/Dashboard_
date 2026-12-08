import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite serves public/ as-is, so public/data/books.json is at /data/books.json.
export default defineConfig({
  plugins: [react()],
  // npm test (Vitest). Component tests opt into jsdom with a comment at the top.
  test: {
    include: ['tests/**/*.test.{js,jsx}'],
  },
});
