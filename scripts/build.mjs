// One build -> dist/chrome and dist/firefox. Run with --watch to rebuild on change.
import { build } from 'vite';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICON_SIZES, renderIcon } from './icons.mjs';
import { createManifest } from './manifest.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const watch = process.argv.includes('--watch');
const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

// Content scripts and workers can't share chunks, so each entry is its own self-contained IIFE.
const entries = {
  background: 'src/background/index.ts',
  content: 'src/content/index.ts',
  popup: 'src/popup/index.ts',
  options: 'src/options/index.ts',
};

async function buildTarget(target) {
  const outDir = resolve(root, 'dist', target);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  for (const [name, entry] of Object.entries(entries)) {
    await build({
      root,
      configFile: false,
      logLevel: 'warn',
      build: {
        outDir,
        emptyOutDir: false,
        minify: !watch,
        sourcemap: watch,
        watch: watch ? {} : null,
        lib: { entry: resolve(root, entry), name, formats: ['iife'], fileName: () => `${name}.js` },
      },
    });
  }

  cpSync(resolve(root, 'src/popup/popup.html'), resolve(outDir, 'popup.html'));
  cpSync(resolve(root, 'src/shared/ui.css'), resolve(outDir, 'ui.css'));
  cpSync(resolve(root, 'src/options/options.html'), resolve(outDir, 'options.html'));
  mkdirSync(resolve(outDir, 'icons'), { recursive: true });
  for (const size of ICON_SIZES) {
    writeFileSync(resolve(outDir, 'icons', `icon-${size}.png`), renderIcon(size));
    writeFileSync(resolve(outDir, 'icons', `gray-${size}.png`), renderIcon(size, true));
  }
  writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify(createManifest(target, version, ICON_SIZES), null, 2));
}

for (const target of ['chrome', 'firefox']) await buildTarget(target);
if (!watch) console.log('Built dist/chrome and dist/firefox');
