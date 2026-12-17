import { defineConfig } from 'vitest/config';

// For code that runs outside the browser. The Angular tests run with "ng test".
export default defineConfig({
  test: {
    environment: 'node',
    include: ['eslint.config.spec.ts', 'tools/**/*.spec.ts', 'worker/**/*.spec.ts'],
  },
});
