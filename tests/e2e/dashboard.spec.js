import { test, expect } from '@playwright/test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateDataset, writeWorkbook } from '../../tools/make_fake_workbook.mjs';

const URL = pathToFileURL(resolve('dist/AttainmentDashboard.html')).href;
const LONG_NOTE = 'Long fake note for testing. '.repeat(6).trim();

let dir;
let dataset;
let file;
let kept;     // department sheets the user keeps
let concerns; // the generated concerns on those sheets

test.beforeAll(async () => {
  if (!existsSync(resolve('dist/AttainmentDashboard.html'))) throw new Error('Run "npm run build" first.');
  dir = mkdtempSync(join(tmpdir(), 'attainment-e2e4-'));
  dataset = generateDataset({ seed: 31, departments: 4, rowsPerSheet: 40, pupils: 45, headerRows: [3, 6, 2, 5] });
  dataset.sheets.find((s) => s.kind === 'department').rows[0].teacherNotes = LONG_NOTE;
  file = join(dir, 'dashboard_FAKE.xlsx');
  await writeWorkbook(dataset, file);
  kept = dataset.answerKey.departmentSheets.slice(0, 3).map((s) => s.name);
  concerns = dataset.concerns.filter((c) => kept.includes(c.department));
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

const distinct = (list, f) => new Set(list.map(f)).size;
const multiDept = (list) => {
  const m = new Map();
  for (const c of list) (m.get(c.candidateNumber) ?? m.set(c.candidateNumber, new Set()).get(c.candidateNumber)).add(c.department);
  return [...m.values()].filter((s) => s.size > 1).length;
};

/** Load the workbook, leave out the fourth department, confirm headers, open the dashboard. */
async function openDashboard(page) {
  await page.goto(URL);
  await page.getByTestId('file-input').setInputFiles(file);
  await page.getByRole('checkbox', { name: `Include sheet ${dataset.answerKey.departmentSheets[3].name}`, exact: true }).uncheck();
  await page.getByTestId('continue').click();
  await page.getByTestId('confirm-all').click();
  await page.getByTestId('continue-dashboard').click();
  await page.getByTestId('open-dashboard').click();
  await expect(page.getByTestId('dashboard')).toBeVisible();
}

test('full journey: load, exclude a sheet, confirm headers, filter and open a pupil profile', async ({ page }) => {
  const check = guard(page);
  await openDashboard(page);

  // Overview matches the generator for the three kept sheets.
  await expect(page.getByTestId('ov-concerns')).toContainText(String(concerns.length));
  await expect(page.getByTestId('ov-pupils')).toContainText(String(distinct(concerns, (c) => c.candidateNumber)));
  await expect(page.getByTestId('ov-multi')).toContainText(String(multiDept(concerns)));
  await expect(page.getByTestId('ov-awaiting')).toContainText(String(concerns.filter((c) => c.ptAction == null).length));
  // Departments at a glance: one row each, with concerns, pupils and awaiting PT action.
  const glance = page.getByTestId('glance-row');
  await expect(glance).toHaveCount(3);
  const first = concerns.filter((c) => c.department === kept[0]);
  await expect(glance.first()).toContainText(kept[0]);
  await expect(glance.first().locator('td').nth(0)).toContainText(String(first.length));
  await expect(glance.first().locator('td').nth(1)).toHaveText(String(distinct(first, (c) => c.candidateNumber)));
  await expect(glance.first().locator('td').nth(2)).toHaveText(String(first.filter((c) => c.ptAction == null).length));

  // Concern themes, with a tooltip on hover.
  await expect(page.getByTestId('chart-themes').locator('.bar-row').first()).toContainText('Attendance');
  await page.getByTestId('chart-themes').locator('.bar-row').first().hover();
  await expect(page.getByTestId('tooltip')).toBeVisible();
  await expect(page.getByTestId('tooltip')).toContainText('Attendance');

  // Selecting a department filters the whole dashboard.
  const dept = kept[1];
  const inDept = concerns.filter((c) => c.department === dept);
  await page.getByTestId('dept-glance').getByRole('button', { name: dept, exact: true }).click();
  await expect(page.getByTestId('filter-department')).toHaveValue(dept);
  await expect(page.getByTestId('filter-status')).toContainText(`Showing ${inDept.length} of ${concerns.length} concerns. Department: ${dept}`);
  await expect(page.getByTestId('ov-concerns')).toContainText(String(inDept.length));
  await expect(page.getByTestId('ov-pupils')).toContainText(String(distinct(inDept, (c) => c.candidateNumber)));

  // Subject options are narrowed to the department's subjects.
  const subjects = [...new Set(inDept.map((c) => c.subject))].sort();
  const options = (await page.getByTestId('filter-subject').locator('option').allTextContents()).slice(1).map((t) => t.replace(/ \(\d+\)$/, ''));
  expect(options.sort()).toEqual(subjects);
  await page.getByTestId('filter-subject').selectOption(subjects[0]);
  const inSubject = inDept.filter((c) => c.subject === subjects[0]);
  await expect(page.getByTestId('ov-concerns')).toContainText(String(inSubject.length));

  // A date range.
  await page.getByTestId('clear-filters').click();
  await page.getByTestId('filter-from').fill('2026-10-01');
  await page.getByTestId('filter-to').fill('2026-10-31');
  await page.getByTestId('filter-to').blur();
  const october = concerns.filter((c) => c.date >= new Date(Date.UTC(2026, 9, 1)) && c.date <= new Date(Date.UTC(2026, 9, 31)));
  await expect(page.getByTestId('ov-concerns')).toContainText(String(october.length));
  await expect(page.getByTestId('filter-preset')).toHaveValue('custom');
  await page.getByTestId('filter-preset').selectOption('all');
  await expect(page.getByTestId('ov-concerns')).toContainText(String(concerns.length));

  // Pupils: most concerns first; the profile links every department.
  await page.getByTestId('tab-pupils').click();
  const counts = new Map();
  for (const c of concerns) counts.set(c.candidateNumber, (counts.get(c.candidateNumber) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1])[0];
  await expect(page.getByTestId('pupil-row').first().locator('td').nth(2)).toHaveText(String(top[1]));
  await page.getByTestId('pupil-search').fill(top[0]);
  await expect(page.getByTestId('pupil-row')).toHaveCount(1);
  await page.getByTestId('pupil-row').getByTestId('pupil-link').click();

  const mine = concerns.filter((c) => c.candidateNumber === top[0]);
  await expect(page.getByTestId('profile')).toBeVisible();
  await expect(page.getByTestId('pf-concerns')).toContainText(String(mine.length));
  await expect(page.getByTestId('pf-departments')).toContainText(String(distinct(mine, (c) => c.department)));
  await expect(page.getByTestId('timeline-item')).toHaveCount(mine.length);
  for (const dpt of new Set(mine.map((c) => c.department))) await expect(page.getByTestId('pf-dept-list')).toContainText(dpt);
  // Every teacher is listed, and grouping by teacher gives one group per teacher with all concerns still shown.
  const teachers = new Set(mine.map((c) => c.teacher));
  for (const t of teachers) await expect(page.getByTestId('pf-teachers')).toContainText(t);
  await page.getByTestId('tl-group').selectOption('teacher');
  await expect(page.getByTestId('timeline-group')).toHaveCount(teachers.size);
  await expect(page.getByTestId('timeline-item')).toHaveCount(mine.length);
  await page.getByTestId('tl-group').selectOption('date');
  await expect(page.getByTestId('timeline-group')).toHaveCount(0);
  // Notes are shown in full on the profile.
  const noted = mine.find((c) => c.teacherNotes);
  await expect(page.getByTestId('timeline')).toContainText(noted.teacherNotes);

  // Screen-sharing toggles.
  await page.getByTestId('toggle-mask').check();
  await expect(page.getByTestId('profile-name')).toHaveText(/^[A-Z]\. [A-Z]\.$/);
  await page.getByTestId('toggle-hideNotes').check();
  await expect(page.getByTestId('timeline')).not.toContainText(noted.teacherNotes);
  await expect(page.getByTestId('timeline')).toContainText('Notes hidden');
  await page.getByTestId('profile-back').click();
  await expect(page.getByTestId('pupil-table')).toBeVisible();
  for (const link of await page.getByTestId('pupil-link').allTextContents()) expect(link).toMatch(/^([A-Z]\. ?)+$/);
  await check();
});

test('follow-up list, whole-sheet table and closing the file', async ({ page }) => {
  const check = guard(page);
  await openDashboard(page);

  // Follow-up: every concern without a PT action, oldest first.
  await page.getByTestId('tab-followup').click();
  const awaiting = concerns.filter((c) => c.ptAction == null).sort((a, b) => a.date - b.date);
  await expect(page.getByTestId('followup-summary')).toHaveText(`${awaiting.length} concerns have no PT action yet, oldest first.`);
  const shownRows = Math.min(awaiting.length, 50);
  await expect(page.getByTestId('followup-row')).toHaveCount(shownRows);
  const dd = (d) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  await expect(page.getByTestId('followup-row').first().locator('td').first()).toHaveText(dd(awaiting[0].date));

  // Departments & subjects: charts and the whole-sheet table with notes.
  await page.getByTestId('tab-departments').click();
  for (const id of ['chart-subjects', 'chart-levels', 'chart-teachers', 'chart-teacher-action', 'chart-pt-action']) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  await page.getByTestId('chart-levels').getByText('Show as a table').click();
  await expect(page.getByTestId('chart-levels').locator('table')).toBeVisible();

  await expect(page.getByTestId('rows-count')).toHaveText(`${concerns.length} rows`);
  await expect(page.getByTestId('concern-row')).toHaveCount(50);
  await page.getByTestId('rows-more').click();
  await expect(page.getByTestId('concern-row')).toHaveCount(Math.min(100, concerns.length));

  // Long notes expand on click.
  // Typing re-renders the page on every key; focus and caret stay in the box.
  await page.getByTestId('rows-search').click();
  await page.getByTestId('rows-search').pressSequentially('Long fake note');
  await expect(page.getByTestId('rows-search')).toBeFocused();
  await expect(page.getByTestId('rows-search')).toHaveValue('Long fake note');
  await expect(page.getByTestId('concern-row')).toHaveCount(1);
  const note = page.getByTestId('long-note');
  const onScreen = note.locator('span.screen-only');
  await expect(onScreen).not.toContainText(LONG_NOTE);
  await note.getByRole('button', { name: 'more' }).click();
  await expect(onScreen).toContainText(LONG_NOTE);

  // Sort by date, oldest first.
  await page.getByTestId('rows-search').fill('');
  await page.locator('button.sort[data-sort="date"]').click();
  const oldest = [...concerns].sort((a, b) => a.date - b.date)[0];
  await expect(page.getByTestId('concern-row').first().locator('td').first()).toHaveText(dd(oldest.date));

  // Hidden notes are not searchable.
  await page.getByTestId('toggle-hideNotes').check();
  await page.getByTestId('rows-search').fill('Long fake note');
  await expect(page.getByTestId('concern-row')).toHaveCount(0);

  // Closing the file clears everything.
  await page.getByTestId('close-file').click();
  await expect(page.getByTestId('file-input')).toBeAttached();
  await expect(page.getByTestId('dashboard')).toHaveCount(0);
  await check();
});

test('works the same with a one-department file', async ({ page }) => {
  const check = guard(page);
  const one = generateDataset({ seed: 2, departments: 1, rowsPerSheet: 30, pupils: 20, extraSheets: false });
  const path = join(dir, 'one_FAKE.xlsx');
  await writeWorkbook(one, path);
  await page.goto(URL);
  await page.getByTestId('file-input').setInputFiles(path);
  await page.getByTestId('continue').click();
  await page.getByTestId('confirm-all').click();
  await page.getByTestId('continue-dashboard').click();
  await page.getByTestId('open-dashboard').click();
  await expect(page.getByTestId('ov-concerns')).toContainText(String(one.answerKey.concernCount));
  await expect(page.getByTestId('ov-multi')).toContainText('0');
  await expect(page.getByTestId('filter-department').locator('option')).toHaveCount(2);
  await page.getByTestId('tab-pupils').click();
  await expect(page.getByTestId('pupil-count')).toHaveText(`${one.answerKey.pupilCount} pupils`);
  await check();
});
