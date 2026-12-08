import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { CSP } from './src/privacy.js';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
export const OUTPUT_FILE = 'AttainmentDashboard.html';

/** Adds the Content-Security-Policy to the built file only (it would block the dev server's live reload). */
function cspPlugin() {
  return {
    name: 'attainment-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      ),
    },
  };
}

/** Renames dist/index.html to the distributable file name. */
function renameOutput() {
  return {
    name: 'attainment-rename',
    apply: 'build',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      const html = bundle['index.html'];
      if (html) html.fileName = OUTPUT_FILE;
    },
  };
}

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [cspPlugin(), viteSingleFile(), renameOutput()],
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false },
  test: {
    include: ['tests/unit/**/*.test.js'],
    testTimeout: 30000,
  },
});
