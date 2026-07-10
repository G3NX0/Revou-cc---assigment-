import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    // vmForks pool is required for Node.js v24 compatibility with Vitest 4.x
    pool: 'vmForks',
  },
});
