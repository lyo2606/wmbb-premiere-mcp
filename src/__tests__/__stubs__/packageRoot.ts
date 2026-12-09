/**
 * Jest stand-in for src/utils/packageRoot.ts, wired up via moduleNameMapper in
 * jest.config.js. The real module uses `import.meta`, which the CJS test
 * transform cannot parse. Jest's rootDir is the package root.
 */

import { join } from 'path';

export const PACKAGE_ROOT = join(__dirname, '..', '..', '..');
