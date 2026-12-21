import { defineConfig } from 'vitest/config';

// Unit tests run anywhere. *.emulator.test.ts files need the Firestore emulator,
// so run them from the repo root with `npm run test:functions`.
const withEmulator = Boolean(process.env['FIRESTORE_EMULATOR_HOST']);

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.test.ts'],
    exclude: withEmulator ? [] : ['src/**/*.emulator.test.ts'],
    fileParallelism: !withEmulator,
  },
});
