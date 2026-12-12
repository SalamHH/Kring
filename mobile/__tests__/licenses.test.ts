/**
 * assets/licenses.json («Kilder og lisenser») must match what is installed: every app dependency
 * is listed at its installed version, with a licence text. If this fails, run
 * `node scripts/licenses.mjs` after the package change.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

import licenses from '@/assets/licenses.json';

const root = join(__dirname, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
/** Types only, or debug builds only. */
const NOT_SHIPPED = (name: string) => name.startsWith('@types/') || name === 'expo-dev-client';

describe('licenses.json', () => {
  it.each(Object.keys(pkg.dependencies).filter((n) => !NOT_SHIPPED(n)))('lists %s at its installed version', (name) => {
    const installed = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')).version;
    const entry = licenses.packages.find((p) => p.name === name && p.version === installed);
    expect(entry).toBeDefined();
  });

  it('has a licence text for every entry', () => {
    const texts = licenses.texts as Record<string, string>;
    for (const e of [...licenses.packages, ...licenses.native]) {
      expect(e.text && texts[e.text]?.length).toBeGreaterThan(100);
    }
  });
});
