import { defineConfig } from 'vitest/config';

// Security rules tests. They need the Firestore emulator: run `npm run test:rules`.
export default defineConfig({
  test: {
    include: ['tests/rules/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 15000,
  },
});
