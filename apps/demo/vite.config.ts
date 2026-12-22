import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const source = (path: string) => fileURLToPath(new URL(`../../packages/${path}`, import.meta.url));

export default defineConfig({
  // Relative paths let the built files be served from any folder.
  base: './',
  plugins: [react()],
  resolve: {
    // Use the engine's sources, so changes to them show up immediately.
    alias: {
      '@openstudy/core/sample-data': source('core/src/sample-data.ts'),
      '@openstudy/core': source('core/src/index.ts'),
      '@openstudy/schemas': source('schemas/src/index.ts'),
      '@openstudy/analytics': source('analytics/src/index.ts'),
      '@openstudy/revision': source('revision/src/index.ts'),
    },
  },
});
