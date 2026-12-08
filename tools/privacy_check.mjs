#!/usr/bin/env node
/**
 * Privacy check: stops pupil data from being committed to the repository.
 *
 * Rules (see PLAN.md, section 2):
 *   1. Spreadsheet / data files are blocked, except clearly fake fixtures:
 *      tests/fixtures/<name containing FAKE>.xlsx
 *   2. Text files must not contain 9-digit numbers (SCN / candidate number
 *      format). A line can opt out with the marker "privacy-check: allow".
 *
 * Usage:
 *   node tools/privacy_check.mjs --staged   # files staged for commit (pre-commit hook)
 *   node tools/privacy_check.mjs --all      # every tracked file (CI)
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const BLOCKED_EXTENSIONS = [
  'xlsx', 'xlsm', 'xls', 'xlsb', 'xltx', 'ods', 'csv', 'tsv',
  'parquet', 'sqlite', 'sqlite3', 'db', 'mdb', 'accdb', 'sav', 'dta',
];

/** The only data files allowed in the repo: clearly-named fake fixtures. */
export const FAKE_FIXTURE_PATTERN = /^tests\/fixtures\/[^/]*FAKE[^/]*\.xlsx$/;

/** Exactly nine digits, not part of a longer number or word. */
export const CANDIDATE_NUMBER_PATTERN = /(?<![\w.])\d{9}(?![\w])/;

export const ALLOW_MARKER = 'privacy-check: allow';

/** Files that are machine-generated and cannot contain pupil data. */
const SKIP_CONTENT_SCAN = new Set(['package-lock.json']);

function extensionOf(path) {
  const m = /\.([^./]+)$/.exec(path);
  return m ? m[1].toLowerCase() : '';
}

function looksBinary(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

/**
 * Check a list of files.
 * @param {string[]} paths repo-relative paths using "/" separators
 * @param {(path: string) => Buffer} readFile returns file content
 * @returns {{path: string, line?: number, reason: string}[]} problems found
 */
export function checkFiles(paths, readFile) {
  const problems = [];
  for (const path of paths) {
    const ext = extensionOf(path);
    if (BLOCKED_EXTENSIONS.includes(ext)) {
      if (!FAKE_FIXTURE_PATTERN.test(path)) {
        problems.push({
          path,
          reason: `.${ext} data files are not allowed. Only fake fixtures named tests/fixtures/*FAKE*.xlsx may be committed.`,
        });
      }
      continue; // binary data file: no text scan
    }
    if (SKIP_CONTENT_SCAN.has(path.split('/').pop())) continue;

    const buf = readFile(path);
    if (!buf || looksBinary(buf)) continue;
    const lines = buf.toString('utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      if (line.includes(ALLOW_MARKER)) return;
      if (CANDIDATE_NUMBER_PATTERN.test(line)) {
        problems.push({
          path,
          line: i + 1,
          reason: 'contains a 9-digit number that looks like a candidate number.',
        });
      }
    });
  }
  return problems;
}

function git(args) {
  return execFileSync('git', args, { maxBuffer: 256 * 1024 * 1024 });
}

function listFiles(mode) {
  const args = mode === 'staged'
    ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']
    : ['ls-files', '-z'];
  return git(args).toString('utf8').split('\0').filter(Boolean);
}

function main() {
  const mode = process.argv.includes('--staged') ? 'staged' : 'all';
  const files = listFiles(mode);
  // Both modes read the version in the git index (what will be / is committed).
  const read = (p) => git(['show', `:${p}`]);
  const problems = checkFiles(files, read);

  if (problems.length === 0) {
    console.log(`privacy check passed (${files.length} ${mode} file(s) checked)`);
    return;
  }
  console.error('\nPRIVACY CHECK FAILED: possible pupil data in the commit.\n');
  for (const p of problems) {
    console.error(`  ${p.path}${p.line ? `:${p.line}` : ''}  ${p.reason}`);
  }
  console.error(
    '\nPupil data must never be committed (PLAN.md, section 2).\n' +
    'Remove or unstage the file(s). If a 9-digit number is genuinely not a\n' +
    `candidate number, add the comment "${ALLOW_MARKER}" on that line.\n`,
  );
  process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
