#!/usr/bin/env node
/**
 * Build a release (PLAN.md, Stage 6).
 *
 *   npm run release              # tests, then this script
 *   node tools/release.mjs [--allow-dirty]
 *
 * Writes release/attainment-dashboard-v<version>/ with:
 *   AttainmentDashboard.html     the dashboard (one self-contained file)
 *   User-Guide.html              short guide for staff
 *   Data-Protection-Notes.html   notes for the DPO / DPIA
 *   THIRD-PARTY-LICENCES.txt     licences of the code bundled into the dashboard
 *   RELEASE-NOTES.txt            version, source commit, checks
 *   SHA256SUMS.txt               checksums of the files above
 * and a zip of that folder with its own .sha256 file.
 *
 * Release files are never committed (release/ is git-ignored). They hold no
 * pupil data: the dashboard only reads a workbook when someone opens it.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { marked } from 'marked';
import { zipSync } from 'fflate';
import { CSP } from '../src/privacy.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DASHBOARD = 'AttainmentDashboard.html';
const args = new Set(process.argv.slice(2));

const run = (cmd, a, opts = {}) => execFileSync(cmd, a, { cwd: ROOT, encoding: 'utf8', ...opts }).trim();
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const fail = (msg) => { console.error(`\nRelease stopped: ${msg}`); process.exit(1); };
const step = (msg) => console.log(`• ${msg}`);

/** Package name from a bundled module path, e.g. ".../node_modules/@a/b/x.js" -> "@a/b". */
export function packageOf(id) {
  const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id.replaceAll('\\', '/'));
  return m ? m[1] : null;
}

/** Fill {{NAME}} placeholders; an unknown placeholder is an error. */
export function fill(text, values) {
  return text.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, k) => {
    if (!(k in values)) throw new Error(`No value for {{${k}}}`);
    return values[k];
  });
}

const DOC_CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** A Markdown document as one offline, printable HTML page. */
export function docPage(title, markdown) {
  const body = marked.parse(markdown, { gfm: true });
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${DOC_CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${esc(title)}</title>
<style>
  body { font-family: "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif; color: #1d2330; line-height: 1.5; max-width: 52rem; margin: 0 auto; padding: 1.5rem; }
  h1 { color: #1f5fa8; font-size: 1.6rem; } h2 { margin-top: 2rem; border-bottom: 1px solid #d5dbe3; padding-bottom: 0.2rem; font-size: 1.25rem; }
  table { border-collapse: collapse; width: 100%; margin: 0.75rem 0; font-size: 0.92rem; }
  th, td { border: 1px solid #d5dbe3; padding: 0.35rem 0.55rem; text-align: left; vertical-align: top; }
  th { background: #f1f4f8; }
  code { background: #f1f4f8; padding: 0.05rem 0.3rem; border-radius: 3px; overflow-wrap: anywhere; }
  pre { background: #f6f7f9; padding: 0.75rem; overflow-x: auto; line-height: 1.3; }
  pre code { background: none; padding: 0; }
  a { color: #1f5fa8; }
  @media print { body { max-width: none; padding: 0; font-size: 10pt; } h2, h3 { break-after: avoid; } tr, pre { break-inside: avoid; } }
</style>
</head>
<body>
${body}</body>
</html>
`;
}

async function main() {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const version = pkg.version;
  console.log(`Building release v${version}\n`);

  // 1. Source state.
  const commit = run('git', ['rev-parse', 'HEAD']);
  const dirty = run('git', ['status', '--porcelain']);
  if (dirty && !args.has('--allow-dirty')) fail('there are uncommitted changes. Commit them first (or pass --allow-dirty for a trial build).');
  step(`source ${commit.slice(0, 12)}${dirty ? ' (with uncommitted changes: trial build only)' : ''}`);

  // 2. No pupil data in the repository.
  run('node', ['tools/privacy_check.mjs', '--all'], { stdio: 'pipe' });
  step('privacy check passed');

  // 3. Build, recording which packages end up inside the file.
  const bundled = new Set();
  await build({
    root: ROOT,
    logLevel: 'warn',
    plugins: [{
      name: 'release-collect-packages',
      enforce: 'pre',
      generateBundle(_opts, bundle) {
        for (const chunk of Object.values(bundle)) {
          for (const id of chunk.moduleIds ?? Object.keys(chunk.modules ?? {})) {
            const p = packageOf(id);
            if (p) bundled.add(p);
          }
        }
      },
    }],
  });
  const html = readFileSync(join(ROOT, 'dist', DASHBOARD));
  const text = html.toString('utf8');
  if (!text.includes(`<meta http-equiv="Content-Security-Policy" content="${CSP}" />`)) fail('the built file has no Content-Security-Policy.');
  if (/<script[^>]+\bsrc=|<link[^>]+\bhref=/i.test(text)) fail('the built file refers to outside scripts or styles.');
  if (!bundled.size) fail('could not work out which packages are bundled.');
  const hash = sha256(html);
  step(`built ${DASHBOARD} (${(html.length / 1024).toFixed(0)} KB), SHA-256 ${hash}`);
  step(`bundled packages: ${[...bundled].sort().join(', ')}`);

  // 4. Known vulnerabilities in runtime dependencies (needs the npm registry).
  let audit = 'not checked (npm registry unreachable)';
  try {
    const out = execFileSync('npm', ['audit', '--omit=dev', '--json'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const total = JSON.parse(out).metadata?.vulnerabilities?.total ?? 0;
    audit = total ? `${total} known vulnerabilities (see npm audit)` : 'no known vulnerabilities';
  } catch (e) {
    try { const v = JSON.parse(e.stdout).metadata?.vulnerabilities; if (v) audit = `${v.total} known vulnerabilities (see npm audit)`; } catch { /* keep "not checked" */ }
  }
  step(`npm audit: ${audit}`);

  // 5. Licences of the bundled code.
  const licences = [...bundled].sort().map((name) => {
    const dir = join(ROOT, 'node_modules', name);
    const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
    if (!file) fail(`no licence file found for ${name}.`);
    return { name, version: p.version, license: p.license, text: readFileSync(join(dir, file), 'utf8').trim() };
  });
  const licenceText = [
    `Third-party code bundled into ${DASHBOARD} v${version}`,
    '',
    ...licences.map((l) => `${'='.repeat(72)}\n${l.name} ${l.version} (${l.license})\n${'='.repeat(72)}\n\n${l.text}\n`),
  ].join('\n');

  // 6. Documents.
  const today = new Date().toISOString().slice(0, 10);
  const values = {
    VERSION: version, DATE: today, SHA256: hash, CSP, AUDIT: audit,
    BUNDLED: licences.map((l) => `${l.name} ${l.version}`).join(', '),
  };
  const docs = {
    'User-Guide.html': docPage(`Attainment Tracker Dashboard: user guide (v${version})`, fill(readFileSync(join(ROOT, 'docs/USER_GUIDE.md'), 'utf8'), values)),
    'Data-Protection-Notes.html': docPage(`Attainment Tracker Dashboard: data-protection notes (v${version})`, fill(readFileSync(join(ROOT, 'docs/DATA_PROTECTION.md'), 'utf8'), values)),
  };
  const notes = [
    `Attainment Tracker Dashboard v${version}`,
    '',
    `Built:        ${today}`,
    `Source:       commit ${commit}${dirty ? ' WITH UNCOMMITTED CHANGES (trial build: do not distribute)' : ''}`,
    `Node.js:      ${process.version}`,
    `Dashboard:    ${DASHBOARD}`,
    `SHA-256:      ${hash}`,
    `Bundled code: ${values.BUNDLED}`,
    `npm audit:    ${audit}`,
    '',
    'Contents',
    `  ${DASHBOARD.padEnd(28)} the dashboard: open it in Edge or Chrome on a council device`,
    `  ${'User-Guide.html'.padEnd(28)} how to use it`,
    `  ${'Data-Protection-Notes.html'.padEnd(28)} for the Data Protection Officer`,
    `  ${'THIRD-PARTY-LICENCES.txt'.padEnd(28)} licences of the bundled code`,
    `  ${'SHA256SUMS.txt'.padEnd(28)} checksums; check the dashboard before use (see the user guide)`,
    '',
    'The build is reproducible: building this commit again gives a dashboard with the same SHA-256.',
    'Before release, the unit and browser tests are run (npm run release does this).',
    '',
  ].join('\n');

  // 7. Write the folder, checksums and zip.
  const name = `attainment-dashboard-v${version}`;
  const outDir = join(ROOT, 'release', name);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const files = {
    [DASHBOARD]: html,
    ...Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, Buffer.from(v)])),
    'THIRD-PARTY-LICENCES.txt': Buffer.from(licenceText),
    'RELEASE-NOTES.txt': Buffer.from(notes),
  };
  const sums = Object.entries(files).map(([f, buf]) => `${sha256(buf)}  ${f}`).join('\n') + '\n';
  files['SHA256SUMS.txt'] = Buffer.from(sums);
  for (const [f, buf] of Object.entries(files)) writeFileSync(join(outDir, f), buf);

  const mtime = new Date('2026-01-01T00:00:00Z');
  const zip = Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([f, buf]) => [`${name}/${f}`, [new Uint8Array(buf), { mtime }]]))));
  const zipPath = join(ROOT, 'release', `${name}.zip`);
  writeFileSync(zipPath, zip);
  writeFileSync(`${zipPath}.sha256`, `${sha256(zip)}  ${name}.zip\n`);

  console.log(`\nRelease ready: release/${name}/ and release/${name}.zip`);
  console.log(`Dashboard SHA-256: ${hash}`);
  if (dirty) console.log('\nThis is a TRIAL build from uncommitted changes. Do not distribute it.');
  const placeholders = (readFileSync(join(ROOT, 'docs/USER_GUIDE.md'), 'utf8') + readFileSync(join(ROOT, 'docs/DATA_PROTECTION.md'), 'utf8')).match(/_\[[^\]]+\]_/g);
  if (placeholders) console.log(`\nStill to fill in before distributing (in docs/): ${[...new Set(placeholders)].join(', ')}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!existsSync(join(ROOT, 'node_modules'))) fail('run "npm install" first.');
  main().catch((e) => fail(e.stack ?? String(e)));
}
