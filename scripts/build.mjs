import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const { name } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

await Promise.all([
  build({
    entryPoints: ['src/host.ts'],
    outfile: 'dist/host.js',
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    target: 'node22',
  }),
  build({
    entryPoints: ['src/client.tsx'],
    outfile: 'dist/client.js',
    bundle: true,
    platform: 'browser',
    format: 'cjs',
    external: ['react', 'react/jsx-runtime'],
    target: 'es2022',
    jsx: 'automatic',
    banner: {
      js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(name)}, factory(require) {
        const module = { exports: {} };
        const exports = module.exports;`,
    },
    footer: { js: 'return module.exports; } });' },
  }),
]);
