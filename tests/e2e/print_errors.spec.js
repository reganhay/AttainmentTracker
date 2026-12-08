/**
 * Stage 5: print-friendly pages and friendly errors.
 */
import { test, expect } from '@playwright/test';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateDataset, writeWorkbook } from '../../tools/make_fake_workbook.mjs';

const URL = pathToFileURL(resolve('dist/AttainmentDashboard.html')).href;
const LONG_NOTE = 'Long fake note for printing. '.repeat(6).trim();

let dir;
let file;

test.beforeAll(async () => {
  if (!existsSync(resolve('dist/AttainmentDashboard.html'))) throw new Error('Run "npm run build" first.');
  dir = mkdtempSync(join(tmpdir(), 'attainment-print-'));
  const dataset = generateDataset({ seed: 52, departments: 2, rowsPerSheet: 30, pupils: 25 });
  dataset.sheets.find((s) => s.kind === 'department').rows[0].teacherNotes = LONG_NOTE;
  file = join(dir, 'print_FAKE.xlsx');
  await writeWorkbook(dataset, file);
});
test.afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

async function openDashboard(page) {
  await page.goto(URL);
  await page.getByTestId('file-input').setInputFiles(file);
  await page.getByTestId('continue').click();
  await page.getByTestId('confirm-all').click();
  await page.getByTestId('continue-dashboard').click();
  await page.getByTestId('open-dashboard').click();
}

test('a pupil profile prints cleanly, with a personal-data warning', async ({ page }) => {
  await openDashboard(page);
  await page.getByTestId('tab-pupils').click();
  await page.getByTestId('pupil-link').first().click();
  await expect(page.getByTestId('profile')).toBeVisible();
  await expect(page.getByTestId('print-warning')).toBeHidden();

  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('print-warning')).toBeVisible();
  await expect(page.getByTestId('print-warning')).toContainText('Contains personal data about pupils');
  await expect(page.getByTestId('profile')).toBeVisible();
  await expect(page.getByTestId('timeline-item').first()).toBeVisible();
  for (const id of ['filters', 'privacy-notice', 'profile-back', 'close-file', 'tab-overview']) {
    await expect(page.getByTestId(id)).toBeHidden();
  }
  await page.emulateMedia({ media: 'screen' });
  await expect(page.getByTestId('filters')).toBeVisible();
});

test('a printed table shows long notes in full', async ({ page }) => {
  await openDashboard(page);
  await page.getByTestId('tab-departments').click();
  await page.getByTestId('rows-search').fill('Long fake note');
  const note = page.getByTestId('concern-row').locator('.crow-note');
  // On screen a one-line preview; on paper the whole note.
  const clipped = await note.evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(clipped).toBe(true);
  await page.emulateMedia({ media: 'print' });
  await expect(note).toHaveText(LONG_NOTE);
  expect(await note.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
  await expect(page.getByTestId('row-toggle')).toBeHidden();
  await expect(page.getByTestId('rows-search')).toBeHidden();
});

test('friendly errors: Excel lock file, password-protected workbook, not a workbook', async ({ page }) => {
  await page.goto(URL);

  const lock = join(dir, '~$print_FAKE.xlsx');
  writeFileSync(lock, 'lock');
  await page.getByTestId('file-input').setInputFiles(lock);
  await expect(page.getByTestId('load-error')).toContainText('temporary file Excel makes');

  // A password-protected .xlsx is an OLE2 container with an "EncryptedPackage" stream.
  const bytes = Buffer.alloc(4096);
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).copy(bytes);
  Buffer.from('EncryptedPackage', 'utf16le').copy(bytes, 1024);
  const locked = join(dir, 'locked_FAKE.xlsx');
  writeFileSync(locked, bytes);
  await page.getByTestId('file-input').setInputFiles(locked);
  await expect(page.getByTestId('load-error')).toContainText('password-protected');

  const page2 = join(dir, 'saved_page_FAKE.xlsx');
  writeFileSync(page2, '<html><body>not a workbook</body></html>');
  await page.getByTestId('file-input').setInputFiles(page2);
  await expect(page.getByTestId('load-error')).toContainText('different kind of file renamed');

  // The page still works afterwards.
  await page.getByTestId('file-input').setInputFiles(file);
  await expect(page.getByTestId('sheet-table')).toBeVisible();
});
