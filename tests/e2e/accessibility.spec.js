/**
 * Stage 5: accessibility. Every screen is checked with axe-core (WCAG 2.1 A
 * and AA rules), and the keyboard journeys are checked by hand: skip link,
 * focus moving to each new screen, arrow keys on the dashboard tabs, and
 * focus returning to the pupil after closing a profile.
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

test.beforeAll(async () => {
  if (!existsSync(resolve('dist/AttainmentDashboard.html'))) throw new Error('Run "npm run build" first.');
  dir = mkdtempSync(join(tmpdir(), 'attainment-a11y-'));
  const dataset = generateDataset({ seed: 41, departments: 3, rowsPerSheet: 40, pupils: 40 });
  dataset.sheets.find((s) => s.kind === 'department').rows[0].teacherNotes = 'Long fake note for testing. '.repeat(6).trim();
  file = join(dir, 'a11y_FAKE.xlsx');
  await writeWorkbook(dataset, file);
});
test.afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

async function expectNoViolations(page, screen) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const found = results.violations.map((v) => `${screen}: ${v.id} (${v.impact}) ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  expect.soft(found).toEqual([]);
}

test('every screen passes the automated WCAG 2.1 AA checks', async ({ page }) => {
  await page.goto(URL);
  await expectNoViolations(page, 'load');

  await page.getByTestId('file-input').setInputFiles({ name: 'notes.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b') });
  await expect(page.getByTestId('load-error')).toBeVisible();
  await expectNoViolations(page, 'load error');

  await page.getByTestId('file-input').setInputFiles(file);
  await expect(page.getByTestId('sheet-table')).toBeVisible();
  await expectNoViolations(page, 'sheets');

  await page.getByTestId('continue').click();
  await expect(page.getByTestId('header-step')).toBeVisible();
  await expectNoViolations(page, 'headers');
  await page.getByTestId('confirm-all').click();
  await expectNoViolations(page, 'headers confirmed');

  await page.getByTestId('continue-dashboard').click();
  await expect(page.getByTestId('ready')).toBeVisible();
  await expectNoViolations(page, 'ready');

  await page.getByTestId('open-dashboard').click();
  await expectNoViolations(page, 'overview');
  for (const tab of ['pupils', 'followup', 'departments']) {
    await page.getByTestId(`tab-${tab}`).click();
    await expectNoViolations(page, tab);
  }
  await page.getByTestId('tab-pupils').click();
  await page.getByTestId('pupil-link').first().click();
  await expect(page.getByTestId('profile')).toBeVisible();
  await expectNoViolations(page, 'profile');
  await page.getByTestId('pf-teachers').getByRole('button').first().click();
  await expect(page.getByTestId('teacher')).toBeVisible();
  await page.getByTestId('row-toggle').first().click();
  await expectNoViolations(page, 'teacher page with a row open');
  await page.getByTestId('tab-departments').click();
  await page.getByTestId('more-filters').click();
  await page.getByTestId('chart-levels').locator('.bar-row').first().click();
  await page.getByTestId('row-toggle').first().click();
  await expectNoViolations(page, 'more filters, a filter chip and an open row');
});

test('keyboard: skip link, focus follows each screen, arrow keys on tabs, focus returns from a profile', async ({ page }) => {
  await page.goto(URL);

  // The first Tab reaches the skip link, which moves focus into the page.
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();

  // Each new screen moves focus to its heading, so a screen reader announces it.
  await page.getByTestId('file-input').setInputFiles(file);
  await expect(page.locator('#sheets-heading')).toBeFocused();
  await page.getByTestId('continue').click();
  await expect(page.locator('#headers-heading')).toBeFocused();
  await page.getByTestId('confirm-all').click();
  await page.getByTestId('continue-dashboard').click();
  await expect(page.locator('#ready-heading')).toBeFocused();
  await page.getByTestId('open-dashboard').click();
  await expect(page.locator('#dashboard-heading')).toBeFocused();

  // Tabs: only the current tab is in the Tab order; arrow keys, Home and End move between them.
  await expect(page.getByRole('tab')).toHaveCount(4);
  await expect(page.locator('[role="tab"][tabindex="0"]')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Overview' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Pupils' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Pupils' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('pupil-table')).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Departments & subjects' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Departments & subjects' })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeFocused();

  // Opening a profile moves focus to the pupil's name; Back returns focus to the same pupil.
  await page.getByRole('tab', { name: 'Pupils' }).click();
  const third = page.getByTestId('pupil-link').nth(2);
  const [surname, knownAs] = (await third.textContent()).split(', ');
  await third.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#profile-heading')).toBeFocused();
  await expect(page.locator('#profile-heading')).toHaveText(`${knownAs} ${surname}`);
  await page.getByTestId('profile-back').click();
  await expect(page.getByTestId('pupil-link').nth(2)).toBeFocused();

  // Filter changes are announced in a live region that stays on the page.
  await page.getByTestId('filter-department').selectOption({ index: 1 });
  await expect(page.getByTestId('announcer')).toContainText('Showing');
});
