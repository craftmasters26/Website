import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@boundless/shared': path.resolve(__dirname, '../../packages/shared/src'),
    },
  },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
