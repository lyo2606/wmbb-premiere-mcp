/**
 * Absolute path of the package root (the folder holding package.json and scripts/).
 *
 * This is the ONLY module that touches `import.meta`. Jest runs the test suite
 * through ts-jest's CJS transform, where `import.meta` is a SyntaxError at load
 * time and takes down every suite that imports this file, even transitively.
 * jest.config.js maps this module to src/__tests__/__stubs__/packageRoot.ts,
 * so keep it tiny and keep `import.meta` out of every other file.
 */

import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// Compiled location is dist/utils/packageRoot.js (src/utils/ under ts-node),
// so the package root is two levels up either way.
export const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
