import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['test/dominio/**/*.test.ts', 'test/server/**/*.test.ts', 'test/scansione/**/*.test.ts'], testTimeout: 20_000, hookTimeout: 30_000 },
});
