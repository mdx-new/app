import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{apps,packages}/*/test/**/*.test.{ts,tsx}', 'tooling/**/*.test.ts'],
    // Server and engine tests touch the file system and open ports, so give them room.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
