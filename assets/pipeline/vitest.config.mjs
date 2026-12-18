import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.spec.mjs'],
    // A level of the made-up car takes about a second, and a slow CI machine three.
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
