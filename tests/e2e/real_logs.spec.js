/**
 * A generated log shaped like the school's real one: hundreds of template rows
 * (#N/A name lookups, nothing entered) after the data, and a typed-in
 * Attainment Concern column. Template rows must not be counted anywhere.
 */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateDataset, writeWorkbook } from '../../tools/make_fake_workbook.mjs';

const URL = pathToFileURL(resolve('dist/AttainmentDashboard.html')).href;
let dir;
let file;
let ds;

test.beforeAll(async () => {
  if (!existsSync(resolve('dist/AttainmentDashboard.html'))) throw new Error('Run "npm run build" first.');
  dir = mkdtempSync(join(tmpdir(), 'attainment-real-e2e-'));
  ds = generateDataset({ seed: 88, departments: 3, rowsPerSheet: 50, pupils: 45, templateRows: 400, typedConcerns: true });
  file = join(dir, 'real_like_FAKE.xlsx');
  await writeWorkbook(ds, file);
});
test.afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

test('template rows are skipped and typed concerns are grouped into themes', async ({ page }) => {
  await page.goto(URL);
  await page.getByTestId('file-input').setInputFiles(file);
  const first = ds.answerKey.departmentSheets[0];
  await expect(page.getByTestId('sheet-table')).toContainText(String(first.rowCount));
  await page.getByTestId('continue').click();
  await page.getByTestId('confirm-all').click();
  await page.getByTestId('continue-dashboard').click();
  await expect(page.getByTestId('ready-summary')).toContainText(`${ds.answerKey.concernCount} concern rows`);
  await expect(page.getByTestId('flag-template')).toContainText('1200 unused template rows skipped');
  await expect(page.getByTestId('tile-awaiting')).toContainText(String(ds.answerKey.awaitingPt));
  await page.getByTestId('open-dashboard').click();
  // The per-sheet data check is a dashboard tab.
  await page.getByTestId('tab-datacheck').click();
  await expect(page.getByTestId('data-check')).toContainText('400 unused template rows skipped');
  await expect(page.getByTestId('data-check')).toContainText('Attainment Concern is typed in');
  await page.getByTestId('tab-overview').click();

  await expect(page.getByTestId('ov-concerns')).toContainText(String(ds.answerKey.concernCount));
  await expect(page.getByTestId('glance-row')).toHaveCount(3);
  const themes = page.getByTestId('chart-themes');
  await expect(themes).toContainText('Attendance');
  await expect(themes).toContainText('Not given');
  const notGiven = ds.concerns.filter((c) => !c.concern).length;
  await expect(themes.locator('[data-testid="theme-row"][data-theme="Not given"] .bar-value')).toHaveText(String(notGiven));
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Selecting a theme filters the dashboard; the filter lists themes, not every typed entry.
  await themes.locator('[data-testid="theme-row"][data-theme="Attendance"]').getByTestId('filter-theme-toggle').click();
  await expect(page.getByTestId('filter-chips')).toContainText('Concern theme: Attendance');
  await page.getByTestId('more-filters').click();
  await expect(page.getByTestId('filter-theme')).toHaveValue('Attendance');
  const options = (await page.getByTestId('filter-theme').locator('option').allTextContents()).map((t) => t.replace(/ \(\d+\)$/, ''));
  expect(options.length).toBeLessThanOrEqual(8);

  // Subject and level charts don't split by type when the column is typed in.
  await page.getByTestId('tab-departments').click();
  await expect(page.getByTestId('chart-subjects')).toContainText('Concerns by subject');
  await expect(page.getByTestId('chart-subjects').locator('.legend')).toHaveCount(0);
});
