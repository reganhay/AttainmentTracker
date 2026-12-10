/**
 * Stage 5 performance target: a 10-sheet workbook with 2,000 concern rows on
 * each sheet loads in under 3 seconds, and the dashboard stays responsive.
 * The workbook is generated (fake data) into a temp folder and deleted after.
 */
import { test, expect } from '@playwright/test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateDataset, writeWorkbook } from '../../tools/make_fake_workbook.mjs';

const URL = pathToFileURL(resolve('dist/AttainmentDashboard.html')).href;
const SHEETS = 10;
const ROWS = 2000;

let dir;
let file;
let dataset;

test.beforeAll(async () => {
  if (!existsSync(resolve('dist/AttainmentDashboard.html'))) throw new Error('Run "npm run build" first.');
  dir = mkdtempSync(join(tmpdir(), 'attainment-perf-'));
  file = join(dir, 'large_FAKE.xlsx');
  dataset = generateDataset({ seed: 5, departments: SHEETS, rowsPerSheet: ROWS, pupils: 1200 });
  await writeWorkbook(dataset, file);
});
test.afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

test(`${SHEETS} sheets × ${ROWS} rows: loads in under 3 seconds and stays responsive`, async ({ page }) => {
  test.setTimeout(60000);
  const timings = {};
  const time = async (label, fn) => { const t = Date.now(); await fn(); timings[label] = Date.now() - t; };

  await page.goto(URL);
  await time('read workbook', async () => {
    await page.getByTestId('file-input').setInputFiles(file);
    await expect(page.getByTestId('sheet-table')).toBeVisible();
  });
  // Seven sheets are named after departments; the other three (and the blank template) are ticked by hand.
  await expect(page.getByTestId('selection-count')).toHaveText(`7 of ${SHEETS + 4} sheets included`);
  for (const s of dataset.answerKey.departmentSheets.filter((x) => !x.named)) {
    await page.getByRole('checkbox', { name: `Include sheet ${s.name}`, exact: true }).check();
  }
  await expect(page.getByTestId('selection-count')).toHaveText(`${SHEETS} of ${SHEETS + 4} sheets included`);
  await time('check headers', async () => {
    await page.getByTestId('continue').click();
    await page.getByTestId('confirm-all').click();
    await expect(page.getByTestId('confirmed-count')).toHaveText(`${SHEETS} of ${SHEETS} sheets confirmed`);
  });
  await time('link pupils', async () => {
    await page.getByTestId('continue-dashboard').click();
    await expect(page.getByTestId('ready')).toBeVisible();
  });
  await time('open dashboard', async () => {
    await page.getByTestId('open-dashboard').click();
    await expect(page.getByTestId('ov-concerns')).toContainText(/20,00\d/); // plus the generator's duplicate-row edge case
  });
  await time('filter by department', async () => {
    await page.getByTestId('filter-department').selectOption({ index: 1 });
    await expect(page.getByTestId('filter-status')).toContainText('Department:');
  });
  await page.getByTestId('clear-filters').click();
  await page.getByTestId('tab-departments').click();
  await time('type 6 characters in the table search', async () => {
    await page.getByTestId('rows-search').pressSequentially('poor t');
    await expect(page.getByTestId('rows-count')).toContainText('match');
  });

  console.log('Timings (ms):', JSON.stringify(timings));
  const load = timings['read workbook'] + timings['link pupils'] + timings['open dashboard'];
  expect(load, 'reading, linking and opening the dashboard').toBeLessThan(3000);
  expect(timings['filter by department']).toBeLessThan(1000);
  expect(timings['type 6 characters in the table search'] / 6, 'per key press').toBeLessThan(250);
});
