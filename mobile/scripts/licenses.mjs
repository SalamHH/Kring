#!/usr/bin/env node
/**
 * Writes assets/licenses.json for «Kilder og lisenser» (M2 step 7): the open-source licences of
 * what ships in the app.
 *
 * - JavaScript: the packages in the production iOS bundle, read from its source map
 *   (`expo export`), so build tools and dev-only packages are left out.
 * - Native modules from npm packages: the pods in ios/Podfile.lock that come from node_modules
 *   (some, such as expo-device, have no JavaScript in the bundle). The dev client's pods are left
 *   out: they are in debug builds only. Needs ios/ (`npx expo prebuild -p ios` or a build).
 * - Native code that doesn't come from an npm package: scripts/licenses/native.json.
 *
 * Run it again after adding, removing or upgrading a package:
 *   node scripts/licenses.mjs
 * It fails if a bundled package has no licence text and no entry in FROM_REPO below.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'assets', 'licenses.json');

/**
 * Packages published from a monorepo without a licence file of their own: the package whose
 * LICENSE is the repository's licence.
 */
const FROM_REPO = {
  '@react-native/': 'react-native',
  'metro-runtime': 'react-native', // facebook/metro, MIT, Meta
  'expo-router': 'expo',
  'standard-navigation': 'expo',
};

function bundledPackageDirs() {
  const out = mkdtempSync(join(tmpdir(), 'kring-licenses-'));
  try {
    execFileSync('npx', ['expo', 'export', '--platform', 'ios', '--source-maps', '--output-dir', out], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'inherit'],
      env: { ...process.env, NODE_ENV: 'production' },
    });
    const jsDir = join(out, '_expo', 'static', 'js', 'ios');
    const map = readdirSync(jsDir).find((f) => f.endsWith('.map'));
    if (!map) throw new Error('no source map in the export');
    const { sources } = JSON.parse(readFileSync(join(jsDir, map), 'utf8'));
    const dirs = new Set();
    for (const s of sources) {
      const i = s.lastIndexOf('node_modules/');
      if (i < 0) continue;
      const parts = s.slice(i + 'node_modules/'.length).split('/');
      const n = parts[0].startsWith('@') ? 2 : 1;
      dirs.add(join(s.slice(0, i), 'node_modules', ...parts.slice(0, n)));
    }
    // Sources are relative to the project root, with a leading slash: /node_modules/…
    return [...dirs].map((d) => join(root, d));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/** The package directories of the pods that come from node_modules, without the dev client's. */
function podPackageDirs() {
  const lock = join(root, 'ios', 'Podfile.lock');
  if (!existsSync(lock)) throw new Error('no ios/Podfile.lock: run `npx expo prebuild -p ios` first');
  const external = readFileSync(lock, 'utf8').split(/^EXTERNAL SOURCES:$/m)[1]?.split(/^\S/m)[0] ?? '';
  const dirs = new Set();
  for (const [, path] of external.matchAll(/:path: "?([^"\n]+)"?/g)) {
    if (!path.includes('node_modules/')) continue;
    let dir = join(root, 'ios', path);
    while (!existsSync(join(dir, 'package.json')) && dir !== root) dir = dirname(dir);
    if (dir === root) continue;
    const { name } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    if (!name.startsWith('expo-dev-')) dirs.add(dir);
  }
  return [...dirs];
}

function licenceFiles(dir) {
  return readdirSync(dir)
    .filter((f) => /^(licen[cs]e|copying)/i.test(f))
    .sort();
}

function licenceText(dir, name) {
  let files = licenceFiles(dir);
  if (!files.length) {
    const key = Object.keys(FROM_REPO).find((k) => (k.endsWith('/') ? name.startsWith(k) : name === k));
    if (!key) return null;
    const repoDir = join(root, 'node_modules', FROM_REPO[key]);
    files = licenceFiles(repoDir).map((f) => join(repoDir, f));
  } else {
    files = files.map((f) => join(dir, f));
  }
  return files.map((f) => readFileSync(f, 'utf8').trim()).join('\n\n') || null;
}

const texts = {};
function textId(text) {
  const id = createHash('sha256').update(text).digest('hex').slice(0, 12);
  texts[id] = text;
  return id;
}

function repoUrl(pkg) {
  const r = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  const url = (r ?? pkg.homepage ?? '')
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^github:/, 'https://github.com/')
    .replace(/\.git$/, '');
  if (/^[\w.-]+\/[\w.-]+$/.test(url)) return `https://github.com/${url}`;
  return url.startsWith('http') ? url : null;
}

const packages = [];
const missing = [];
const seen = new Set();
for (const dir of new Set([...bundledPackageDirs(), ...podPackageDirs()])) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const key = `${pkg.name}@${pkg.version}`;
  if (seen.has(key)) continue;
  seen.add(key);
  const text = licenceText(dir, pkg.name);
  if (!text) missing.push(key);
  packages.push({
    name: pkg.name,
    version: pkg.version,
    license: typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? 'UNKNOWN'),
    url: repoUrl(pkg),
    text: text ? textId(text) : null,
  });
}
if (missing.length) {
  console.error(`No licence text for: ${missing.join(', ')}. Add them to FROM_REPO in scripts/licenses.mjs.`);
  process.exit(1);
}

const nativeDir = join(root, 'scripts', 'licenses');
const native = JSON.parse(readFileSync(join(nativeDir, 'native.json'), 'utf8')).map((n) => ({
  name: n.name,
  version: n.version,
  license: n.license,
  url: n.url,
  text: textId(readFileSync(join(nativeDir, n.textFile), 'utf8').trim()),
}));

const byName = (a, b) => a.name.localeCompare(b.name);
writeFileSync(OUT, JSON.stringify({ packages: packages.sort(byName), native: native.sort(byName), texts }, null, 1) + '\n');
console.log(`${OUT}: ${packages.length} packages, ${native.length} native, ${Object.keys(texts).length} texts`);
