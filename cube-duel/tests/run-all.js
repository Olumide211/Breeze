// Runs every test file in one process and exits non-zero on any failure.
import { summary } from './harness.js';
await import('./state.test.js');
await import('./scramble.test.js');
await import('./validate.test.js');
await import('./solvers.test.js');
process.exit(summary() ? 1 : 0);
