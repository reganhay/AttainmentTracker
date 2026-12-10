import { test, expect } from '@playwright/test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateDataset, writeWorkbook } from '../../tools/make_fake_workbook.mjs';

const URL = pathToFileURL(resolve('dist/AttainmentDashboard.html')).href;
const FIXTURE = resolve('tests/fixtures/attainment_log_FAKE.xlsx');
const HEADER_ROWS = [2, 7, 4, 12];

let dir;
let dataset;
let generated;

test.beforeAll(async () => {
  if (!existsSync(resolve('dist/AttainmentDashboard.html'))) throw new Error('Run "npm run build" first.');
  dir = mkdtempSync(join(tmpdir(), 'attainment-e2e2-'));
  dataset = generateDataset({ seed: 12, departments: 4, rowsPerSheet: 25, headerRows: HEADER_ROWS });
  generated = join(dir, 'headers_FAKE.xlsx');
  await writeWorkbook(dataset, generated);
});
test.afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

function guard(page) {
  const problems = [];
  page.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) problems.push(`request ${r.url()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console ${m.text()}`); });
  return async () => {
    const storage = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }));
    expect(storage).toEqual({ local: 0, session: 0, cookie: '' });
    expect(problems).toEqual([]);
  };
}

const tab = (page, name) => page.locator(`[data-testid="sheet-tab"][data-sheet="${name}"]`);
const summaryRow = (page, name) => page.locator(`[data-testid="header-summary-row"][data-sheet="${name}"]`);
const headerRadio = (page, n) => page.getByRole('radio', { name: `Row ${n} is the header row`, exact: true });

async function open(page, file) {
  await page.goto(URL);
  await page.getByTestId('file-input').setInputFiles(file);
  await expect(page.getByTestId('sheet-table')).toBeVisible();
}

test('confirms the fixture, saves a profile and reaches the ready screen', async ({ page }) => {
  const check = guard(page);
  await open(page, FIXTURE);
  await page.getByTestId('continue').click();

  // First, a summary with the two big choices; nothing technical.
  await expect(page.getByTestId('header-summary-row')).toHaveCount(3);
  await expect(summaryRow(page, 'Technologies')).toContainText('Row 3');
  await expect(page.getByTestId('confirm-all')).toHaveText('Confirm all suggested rows (3)');
  await expect(page.getByTestId('confirm-one')).toBeVisible();
  await expect(page.getByTestId('mapping')).toHaveCount(0);
  await expect(page.getByTestId('report')).toHaveCount(0); // the data check is on the dashboard now

  // One at a time: the preview with the suggested row highlighted.
  await page.getByTestId('confirm-one').click();
  await expect(page.locator('#sheet-heading')).toBeFocused();
  await expect(page.getByTestId('sheet-tab')).toHaveCount(3);
  await expect(page.getByTestId('header-hint')).toHaveText('Suggested header row: 3 (13 of 13 columns recognised).');
  await expect(headerRadio(page, 3)).toBeChecked();
  // Column mapping is optional and hidden until asked for.
  await expect(page.getByTestId('mapping')).toHaveCount(0);
  await expect(page.getByTestId('toggle-columns')).toHaveText('▸ Advanced: check columns (all found)');
  await page.getByTestId('toggle-columns').click();
  await expect(page.getByTestId('toggle-columns')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('mapping')).toBeVisible();
  await page.getByTestId('toggle-columns').click();
  await expect(page.getByTestId('mapping')).toHaveCount(0);

  // Names are masked by default (two name columns on each data row shown).
  const masked = page.getByTestId('masked-cell');
  const shownDataRows = (await page.getByTestId('preview-row').count()) - 3;
  await expect(masked).toHaveCount(shownDataRows * 2);
  await page.getByTestId('show-names').check();
  await expect(masked).toHaveCount(0);
  await page.getByTestId('show-names').uncheck();

  // Save is only possible once every sheet is confirmed.
  await expect(page.getByTestId('save-profile')).toBeDisabled();
  await expect(page.getByTestId('continue-dashboard')).toBeDisabled();
  await page.getByTestId('confirm-sheet').click();
  await expect(tab(page, 'Technologies')).toContainText('✓ Row 3 confirmed');
  await expect(page.getByTestId('sheet-panel')).toHaveAttribute('data-sheet', 'Health & Wellbeing');
  await page.getByTestId('header-summary-link').click();
  await expect(summaryRow(page, 'Technologies')).toContainText('Confirmed');
  await expect(page.getByTestId('confirm-all')).toHaveText('Confirm all suggested rows (2)');
  await page.getByTestId('confirm-all').click();
  await expect(page.getByTestId('confirmed-count')).toHaveText('3 of 3 sheets confirmed');
  await expect(page.getByTestId('all-confirmed')).toContainText('All 3 sheets confirmed');
  await expect(page.getByTestId('continue-dashboard')).toBeFocused();

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-profile').click()]);
  expect(download.suggestedFilename()).toBe('attainment-dashboard-settings.json');
  const text = readFileSync(await download.path(), 'utf8');
  const profile = JSON.parse(text);
  expect(profile.kind).toBe('attainment-tracker-settings');
  expect(profile.sheets.map((s) => [s.name, s.included, s.headerRow])).toEqual([
    ['Technologies', true, 3], ['Health & Wellbeing', true, 3], ['Languages', true, 3],
  ]);
  expect(text).not.toMatch(/\d{5,}/);
  await expect(page.getByTestId('save-message')).toContainText('no pupil data');

  await page.getByTestId('continue-dashboard').click();
  await expect(page.getByTestId('ready-summary')).toHaveText('300 concern rows from 3 sheets.');
  // Stage 3: pupils linked across the three department sheets.
  await expect(page.getByTestId('tile-pupils')).toContainText('72');
  await expect(page.getByTestId('tile-multi')).toContainText('58');
  await expect(page.getByTestId('tile-three')).toContainText('27');
  await expect(page.getByTestId('tile-awaiting')).toContainText('44');
  await expect(page.getByTestId('ready-range')).toContainText('session 2026–27');
  // Open dashboard comes straight after the numbers; data quality is folded away.
  await expect(page.getByTestId('open-dashboard')).toBeVisible();
  await expect(page.getByTestId('quality')).toBeHidden();
  await expect(page.getByTestId('quality-details')).toContainText('Data quality: no problems found');
  await expect(page.getByTestId('flag-names')).toHaveCount(0);
  await expect(page.getByTestId('flag-duplicates')).toHaveCount(0);
  // The ready screen shows counts and row numbers only: no names or candidate numbers.
  await expect(page.getByTestId('ready')).not.toContainText(/\d{9}/);
  await check();
});

test('handles different header rows, a wrong choice, column mapping and a hand-picked sheet', async ({ page }) => {
  const check = guard(page);
  await open(page, generated);
  await page.getByRole('checkbox', { name: 'Include sheet Class List', exact: true }).check();
  await page.getByTestId('continue').click();

  // The hand-picked sheet can't be confirmed with the others.
  await expect(page.getByTestId('confirm-all')).toHaveText('Confirm all suggested rows (4)');
  await expect(page.getByTestId('need-checking')).toContainText('Class List needs checking one at a time');
  await expect(summaryRow(page, 'Class List')).toContainText('Needs checking');

  // Every department sheet gets its own, different, suggested header row.
  await page.getByTestId('confirm-one').click();
  for (const [i, exp] of dataset.answerKey.departmentSheets.entries()) {
    await tab(page, exp.name).click();
    await expect(headerRadio(page, HEADER_ROWS[i])).toBeChecked();
    await expect(page.getByTestId('confirm-sheet')).toBeEnabled();
  }

  // Pick the wrong row: no Candidate Number column, so it can't be confirmed, and it says why.
  const first = dataset.answerKey.departmentSheets[0].name;
  await tab(page, first).click();
  await headerRadio(page, 1).check();
  await expect(page.getByTestId('header-problem')).toContainText('Row 1 has no Candidate Number column');
  await expect(page.getByTestId('confirm-sheet')).toBeDisabled();
  // Clicking anywhere on a row also selects it.
  await page.locator('[data-testid="preview-row"][data-row="2"] td').nth(3).click();
  await expect(headerRadio(page, 2)).toBeChecked();
  await expect(page.getByTestId('header-problem')).toHaveCount(0);
  await expect(page.getByTestId('confirm-sheet')).toBeEnabled();

  // Map a column away and back (under "Advanced: check columns").
  await page.getByTestId('toggle-columns').click();
  await page.getByTestId('map-ptNotes').selectOption('');
  await expect(page.getByTestId('columns-note')).toHaveText('Not found in this sheet: Additional PT Notes.');
  await expect(page.getByTestId('toggle-columns')).toContainText('(1 column not found)');
  await page.getByTestId('map-ptNotes').selectOption({ label: 'M: Additional PT Notes' });
  await expect(page.getByTestId('columns-note')).toHaveCount(0);

  // A sheet included by hand gets a weaker hint and needs checking.
  await tab(page, 'Class List').click();
  await expect(page.getByTestId('header-hint')).toContainText("doesn't look like an attainment log. Row 1 is the closest match");
  await expect(page.getByTestId('columns-note')).toContainText('Not found in this sheet: Subject');

  // "Confirm all" skips the hand-picked sheet; it must be confirmed on its own.
  await page.getByTestId('header-summary-link').click();
  await page.getByTestId('confirm-all').click();
  await expect(page.getByTestId('confirmed-count')).toHaveText('4 of 5 sheets confirmed');
  await expect(page.getByTestId('confirm-one')).toBeFocused();
  await page.getByTestId('confirm-one').click();
  await expect(page.getByTestId('sheet-panel')).toHaveAttribute('data-sheet', 'Class List');
  await page.getByTestId('confirm-sheet').click();
  await expect(page.getByTestId('all-confirmed')).toBeVisible();
  await expect(page.getByTestId('continue-dashboard')).toBeEnabled();

  // Stage 3: the linked data and its data-quality flags (row numbers only), folded away until opened.
  await page.getByTestId('continue-dashboard').click();
  const key = dataset.answerKey;
  await expect(page.getByTestId('ready-summary')).toHaveText(`${key.concernCount + 20} concern rows from 5 sheets.`);
  await expect(page.getByTestId('tile-pupils')).toContainText(String(key.pupilCount));
  await expect(page.getByTestId('quality-details')).toContainText('things to check in the workbook');
  await page.getByTestId('quality-details').locator('summary').click();
  await expect(page.getByTestId('flag-duplicates')).toBeVisible();
  await expect(page.getByTestId('flag-duplicates')).toContainText(`1 row is an exact copy of another row (${first} row`);
  await expect(page.getByTestId('flag-names')).toContainText('1 candidate number has more than one name');
  // The hand-picked Class List has no dates.
  await expect(page.getByTestId('flag-dates')).toContainText('20 rows have a missing or unreadable date');
  await expect(page.getByTestId('flag-dates')).toContainText('Class List rows 2, 3, 4, 5, 6, 7 and 14 more');
  await expect(page.getByTestId('ready')).not.toContainText(/\d{9}/);

  // The full data check is a dashboard tab: across sheets, then each sheet, by row number.
  await page.getByTestId('open-dashboard').click();
  await page.getByTestId('tab-datacheck').click();
  const dc = page.getByTestId('data-check');
  await expect(dc.getByTestId('flag-duplicates')).toContainText(`(${first} row`);
  const report = dc.locator(`[data-testid="report"][data-sheet="${first}"]`);
  await expect(report).toContainText(`header row 2`);
  await expect(report).toContainText(`${key.departmentSheets[0].rowCount} concern rows read below the header row.`);
  await expect(report).toContainText('2 blank rows skipped.');
  await expect(report).toContainText('1 candidate number stored as a number');
  await expect(dc.locator('[data-testid="report"][data-sheet="Class List"]')).toContainText('Not found in this sheet: Subject');
  await expect(dc).not.toContainText(/\d{9}/);
  // Filters don't change it.
  await page.getByTestId('filter-department').selectOption({ index: 1 });
  await expect(report).toContainText('2 blank rows skipped.');

  await page.getByRole('button', { name: 'Back to Ready screen' }).click();
  await page.getByRole('button', { name: 'Back to header rows' }).click();
  await expect(page.getByTestId('header-step')).toBeVisible();
  await check();
});

test('a saved profile restores sheets and header rows in one step', async ({ page }) => {
  const check = guard(page);
  // First visit: only two departments, header rows confirmed, profile saved.
  await open(page, generated);
  const [d0, d1, d2] = dataset.answerKey.departmentSheets.map((s) => s.name);
  await page.getByRole('checkbox', { name: `Include sheet ${d2}`, exact: true }).uncheck();
  await page.getByRole('checkbox', { name: `Include sheet ${dataset.answerKey.departmentSheets[3].name}`, exact: true }).uncheck();
  await page.getByTestId('continue').click();
  await page.getByTestId('confirm-all').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-profile').click()]);
  const profilePath = join(dir, 'saved-settings.json');
  writeFileSync(profilePath, readFileSync(await download.path()));

  // Second visit: a fresh page, same workbook, load the profile.
  await page.reload();
  await open(page, generated);
  await page.getByTestId('profile-input').setInputFiles(profilePath);
  await expect(page.getByTestId('header-step')).toBeVisible();
  await expect(page.getByTestId('header-summary-row')).toHaveCount(2);
  await expect(summaryRow(page, d0)).toContainText(`Row ${HEADER_ROWS[0]}`);
  await expect(summaryRow(page, d0)).toContainText('Confirmed');
  await expect(summaryRow(page, d1)).toContainText(`Row ${HEADER_ROWS[1]}`);
  await expect(page.getByTestId('all-confirmed')).toBeVisible();
  await expect(page.getByTestId('continue-dashboard')).toBeEnabled();
  await summaryRow(page, d0).getByTestId('check-sheet').click();
  await expect(tab(page, d0)).toContainText(`✓ Row ${HEADER_ROWS[0]} confirmed`);
  await expect(page.getByTestId('header-hint')).toHaveText(`Header row ${HEADER_ROWS[0]} comes from your settings profile.`);
  await check();
});

test('rejects a file that is not a clean settings profile', async ({ page }) => {
  await open(page, FIXTURE);
  const bad = join(dir, 'bad-settings.json');
  writeFileSync(bad, JSON.stringify({ kind: 'attainment-tracker-settings', version: 1, sheets: [], pupils: ['x'] }));
  await page.getByTestId('profile-input').setInputFiles(bad);
  await expect(page.getByTestId('profile-error')).toHaveText('Unexpected item "pupils" in the profile.');
  await expect(page.getByTestId('sheet-table')).toBeVisible();
});
