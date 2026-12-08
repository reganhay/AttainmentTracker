/**
 * Stage 5b: Print buttons. Each one shows a warning first, prints only after
 * the user chooses Print, and the printed report is cleared straight after.
 * window.print is replaced with a stub that records the page as it would
 * print; the test then fires "afterprint" itself, as the browser would.
 */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateDataset, writeWorkbook } from '../../tools/make_fake_workbook.mjs';

const URL = pathToFileURL(resolve('dist/AttainmentDashboard.html')).href;
const LONG_NOTE = 'Long fake note for a printed report. '.repeat(5).trim();

let dir;
let file;
let dataset;

test.beforeAll(async () => {
  if (!existsSync(resolve('dist/AttainmentDashboard.html'))) throw new Error('Run "npm run build" first.');
  dir = mkdtempSync(join(tmpdir(), 'attainment-print5b-'));
  dataset = generateDataset({ seed: 57, departments: 2, rowsPerSheet: 40, pupils: 30 });
  dataset.sheets.find((s) => s.kind === 'department').rows[0].teacherNotes = LONG_NOTE;
  file = join(dir, 'print5b_FAKE.xlsx');
  await writeWorkbook(dataset, file);
});
test.afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

async function openDashboard(page) {
  await page.addInitScript(() => {
    window.__prints = [];
    window.print = () => {
      window.dispatchEvent(new Event('beforeprint'));
      const root = document.getElementById('print-root');
      window.__prints.push({
        // Text nodes joined with spaces, so numbers in neighbouring cells don't run together.
        text: (() => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const out = []; while (w.nextNode()) out.push(w.currentNode.data); return out.join(' '); })(),
        classes: document.body.className,
        pageStyle: document.getElementById('print-page-style').textContent,
      });
    };
  });
  const problems = [];
  page.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) problems.push(`request ${r.url()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror ${e.message}`));
  await page.goto(URL);
  await page.getByTestId('file-input').setInputFiles(file);
  await page.getByTestId('continue').click();
  await page.getByTestId('confirm-all').click();
  await page.getByTestId('continue-dashboard').click();
  await page.getByTestId('open-dashboard').click();
  await expect(page.getByTestId('dashboard')).toBeVisible();
  return async () => {
    const storage = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }));
    expect(storage).toEqual({ local: 0, session: 0, cookie: '' });
    expect(problems).toEqual([]);
  };
}

/** The prints recorded so far, once there are `n` of them (printing starts after the dialog closes). */
async function prints(page, n = 1) {
  await expect.poll(() => page.evaluate(() => window.__prints.length)).toBe(n);
  return page.evaluate(() => window.__prints);
}
const finishPrinting = (page) => page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

test('printing a pupil profile: warning first, choices honoured, cleared afterwards', async ({ page }) => {
  const check = await openDashboard(page);
  await page.getByTestId('tab-pupils').click();
  const link = page.getByTestId('pupil-link').first();
  const cn = await link.getAttribute('data-cn');
  const pupil = dataset.concerns.find((c) => c.candidateNumber === cn);
  await link.click();
  await expect(page.getByTestId('profile')).toBeVisible();

  // Cancel prints nothing and returns focus to the button.
  await page.getByTestId('print-profile').click();
  const dialog = page.getByTestId('print-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('contains personal data about a pupil');
  await expect(page.getByTestId('print-cancel')).toBeFocused();
  const axe = await new AxeBuilder({ page }).include('[data-testid="print-dialog"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('print-profile')).toBeFocused();
  expect(await prints(page, 0)).toEqual([]);

  // Print with names left out: initials only.
  await page.getByTestId('print-profile').click();
  await expect(page.getByTestId('print-opt-names')).toBeChecked();
  await page.getByTestId('print-opt-names').uncheck();
  await page.getByTestId('print-confirm').click();
  const [p] = await prints(page);
  expect(p.classes).toContain('printing-report');
  expect(p.text).toContain('Pupil profile');
  expect(p.text).toContain('Contains personal data about pupils');
  expect(p.text).toContain(cn);
  expect(p.text).toContain(`${pupil.knownAs[0]}. ${pupil.surname[0]}.`);
  expect(p.text).not.toContain(pupil.surname);
  expect(p.pageStyle).toContain('@bottom-left');
  expect(p.pageStyle).toContain('Contains personal data about pupils');
  expect(p.pageStyle).toContain('counter(pages)');

  // In the print layout, only the report shows, with its watermark.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('report-profile')).toBeVisible();
  await expect(page.getByTestId('print-watermark')).toBeVisible();
  await expect(page.getByTestId('dashboard')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(page.getByTestId('report-profile')).toBeHidden();

  await finishPrinting(page);
  await expect(page.getByTestId('print-root')).toBeEmpty();
  expect(await page.evaluate(() => document.body.className)).toBe('');
  // The screen itself is unchanged: names still shown.
  await expect(page.getByTestId('profile-name')).toHaveText(`${pupil.knownAs} ${pupil.surname}`);
  await check();
});

test('printing the table prints every matching row, not just the first page', async ({ page }) => {
  const check = await openDashboard(page);
  await page.getByTestId('tab-departments').click();
  await expect(page.getByTestId('concern-row')).toHaveCount(50);
  const total = dataset.concerns.length;
  await expect(page.getByTestId('rows-print')).toHaveText(`Print these ${total} rows…`);
  await page.getByTestId('rows-print').click();
  await expect(page.getByTestId('print-dialog')).toContainText(`all ${total} rows`);
  await page.getByTestId('print-opt-notes').uncheck();
  await page.getByTestId('print-confirm').click();
  await page.emulateMedia({ media: 'print' });
  const report = page.getByTestId('report-rows');
  await expect(report.getByTestId('concern-row')).toHaveCount(total);
  await expect(report).toContainText('Notes hidden');
  await expect(report).not.toContainText(LONG_NOTE);
  await expect(page.getByTestId('print-watermark')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await finishPrinting(page);

  // With a department filter and a search, only those rows; long notes in full.
  const dept = dataset.answerKey.departmentSheets[0].name;
  await page.getByTestId('filter-department').selectOption(dept);
  await page.getByTestId('rows-search').fill('Long fake note');
  await expect(page.getByTestId('rows-print')).toHaveText('Print this row…');
  await page.getByTestId('rows-print').click();
  await page.getByTestId('print-confirm').click();
  const [, second] = await prints(page, 2);
  expect(second.text).toContain(`Department: ${dept}`);
  expect(second.text).toContain('Search: “Long fake note”');
  expect(second.text).toContain('1 row, sorted by date (descending)');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('report-rows').getByTestId('concern-row')).toHaveCount(1);
  await expect(page.getByTestId('report-rows').locator('span.print-only')).toHaveText(LONG_NOTE);
  await page.emulateMedia({ media: 'screen' });
  await finishPrinting(page);
  await expect(page.getByTestId('print-root')).toBeEmpty();
  await check();
});

test('the summary has counts only: no names, candidate numbers, notes or teachers', async ({ page }) => {
  const check = await openDashboard(page);
  await page.getByTestId('print-summary').click();
  await expect(page.getByTestId('print-dialog')).toContainText('counts only');
  await expect(page.getByTestId('print-dialog').locator('input')).toHaveCount(0);
  await page.getByTestId('print-confirm').click();
  const [s] = await prints(page);
  expect(s.classes).toContain('printing-summary');
  expect(s.pageStyle).toContain('Summary: counts only');
  expect(s.text).toContain('Attainment concerns: summary');
  expect(s.text).toContain('Concerns by department and type');
  expect(s.text).not.toMatch(/\d{9}/);
  for (const c of dataset.concerns) {
    for (const v of [c.surname, c.teacher, c.teacherNotes, c.ptNotes]) if (v && v.length > 3) expect(s.text).not.toContain(v);
  }
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('report-summary')).toBeVisible();
  await expect(page.getByTestId('print-watermark')).toHaveCount(0);
  await expect(page.getByTestId('summary-headline')).toContainText(String(dataset.concerns.length));
  await page.emulateMedia({ media: 'screen' });
  await finishPrinting(page);
  await expect(page.getByTestId('print-root')).toBeEmpty();
  await check();
});

test('a report left behind is never printed by Ctrl+P later', async ({ page }) => {
  await openDashboard(page);
  await page.getByTestId('print-summary').click();
  await page.getByTestId('print-confirm').click();
  await expect(page.getByTestId('report-summary')).toHaveCount(1);
  // No afterprint arrived. Printing the page now clears the old report first.
  await page.evaluate(() => {
    window.dispatchEvent(new Event('afterprint')); // ends the button's print
    document.getElementById('print-root').append(document.createElement('p'));
    document.body.classList.add('printing-report');
    window.dispatchEvent(new Event('beforeprint'));
  });
  await expect(page.getByTestId('print-root')).toBeEmpty();
  expect(await page.evaluate(() => document.body.className)).toBe('');
});
