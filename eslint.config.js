import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const useRng = 'The sim must be deterministic: use the seeded RNG in packages/sim/src/rng.ts.';
const noClock = 'The sim must be deterministic: time comes from state.tick, never the wall clock.';

export default defineConfig(
  { ignores: ['**/node_modules/**', '**/dist/**', 'coverage/**', 'archive/**'] },
  js.configs.recommended,
  tseslint.configs.strict,
  {
    // Determinism guard for the simulation core (sim-plan.md §3).
    files: ['packages/sim/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: useRng },
        { object: 'crypto', property: 'getRandomValues', message: useRng },
        { object: 'crypto', property: 'randomUUID', message: useRng },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: noClock },
        { name: 'performance', message: noClock },
        { name: 'setTimeout', message: noClock },
        { name: 'setInterval', message: noClock },
        { name: 'process', message: 'The sim must not depend on the Node runtime.' },
        { name: 'window', message: 'The sim must not depend on the browser.' },
        { name: 'document', message: 'The sim must not depend on the browser.' },
      ],
    },
  },
);
