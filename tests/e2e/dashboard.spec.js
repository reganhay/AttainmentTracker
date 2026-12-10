import { test, expect } from '@playwright/test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateDataset, writeWorkbook } from '../../tools/make_fake_workbook.mjs';
import { themesOf } from '../../src/dashboard/themes.js';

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
const glanceCard = (page, name) => page.locator(`[data-testid="glance-row"][data-dept="${name}"]`);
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
  // Departments at a glance: one card each, with concerns, pupils and awaiting PT action.
  await expect(page.getByTestId('glance-row')).toHaveCount(3);
  for (const name of kept) {
    const mine = concerns.filter((c) => c.department === name);
    const card = glanceCard(page, name);
    await expect(card.getByTestId('glance-concerns')).toHaveText(String(mine.length));
    await expect(card.getByTestId('glance-pupils')).toContainText(`${distinct(mine, (c) => c.candidateNumber)} pupils`);
    await expect(card.getByTestId('glance-awaiting')).toHaveText(String(mine.filter((c) => c.ptAction == null).length));
    await expect(card.getByTestId('dept-flags')).toBeVisible();
    // Main themes: the largest first, with share and count; no escalation figure.
    const top = ['Attendance', 'Behaviour', 'Results & assessments']
      .map((t) => [t, mine.filter((c) => themesOf(c.concern).includes(t)).length]).sort((a, b) => b[1] - a[1])[0];
    await expect(card.getByTestId('glance-themes').locator('li').first()).toContainText(`(${top[1]})`);
    await expect(card).not.toContainText('scalat');
  }

  // Concern themes, with a tooltip on hover.
  await expect(page.getByTestId('theme-row').first()).toContainText('Attendance');
  await page.getByTestId('theme-row').first().locator('.theme-bar').hover();
  await expect(page.getByTestId('tooltip')).toBeVisible();
  await expect(page.getByTestId('tooltip')).toContainText('Attendance');

  // A department's Filter button filters the whole dashboard.
  const dept = kept[1];
  const inDept = concerns.filter((c) => c.department === dept);
  await glanceCard(page, dept).getByTestId('filter-department-toggle').click();
  await expect(glanceCard(page, dept).getByTestId('filter-department-toggle')).toHaveAttribute('aria-pressed', 'true');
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
  // From and To sit under "More filters".
  await expect(page.getByTestId('filter-from')).toHaveCount(0);
  await page.getByTestId('more-filters').click();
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
  await expect(page.getByTestId('pupil-row').first().locator('[data-col="concerns"]')).toHaveText(String(top[1]));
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
  await expect(page.getByTestId('followup-summary')).toHaveText(`${awaiting.length} concerns have no PT action yet.`);
  // Grouped by department, longest wait first, up to 10 rows a group until "Show all".
  const byDept = new Map();
  for (const c of awaiting) byDept.set(c.department, (byDept.get(c.department) ?? 0) + 1);
  await expect(page.getByTestId('followup-group')).toHaveCount(byDept.size);
  const shownRows = [...byDept.values()].reduce((n, k) => n + Math.min(k, 10), 0);
  await expect(page.getByTestId('followup-row')).toHaveCount(shownRows);
  const dd = (d) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  await expect(page.getByTestId('followup-row').first().locator('[data-col="date"]')).toHaveText(dd(awaiting[0].date));
  await expect(page.getByTestId('followup-group').first()).toContainText(awaiting[0].department);
  // Wait bands: 4 weeks or more, 2 to 4 weeks, under 2 weeks (today is the run date).
  const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const old = awaiting.filter((c) => Math.round((today - c.date.getTime()) / 86400000) >= 28);
  await expect(page.getByTestId('band-old')).toContainText(String(old.length));
  await page.getByTestId('band-old').click();
  await expect(page.getByTestId('band-old')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('followup-summary')).toContainText(`Showing the ${old.length} waiting 4 weeks or more.`);
  await page.getByTestId('followup-group-by').selectOption('none');
  await expect(page.getByTestId('followup-group')).toHaveCount(0);
  await expect(page.getByTestId('followup-row')).toHaveCount(Math.min(old.length, 50));
  await page.getByTestId('band-old').click();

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

  // Each row opens into the full concern card, with notes in full.
  // Typing re-renders the page on every key; focus and caret stay in the box.
  await page.getByTestId('rows-search').click();
  await page.getByTestId('rows-search').pressSequentially('Long fake note');
  await expect(page.getByTestId('rows-search')).toBeFocused();
  await expect(page.getByTestId('rows-search')).toHaveValue('Long fake note');
  await expect(page.getByTestId('concern-row')).toHaveCount(1);
  await expect(page.getByTestId('row-detail')).toHaveCount(0);
  await page.getByTestId('row-toggle').click();
  await expect(page.getByTestId('row-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('row-toggle')).toBeFocused();
  await expect(page.getByTestId('row-detail')).toContainText(LONG_NOTE);
  await page.getByTestId('concern-row').locator('[data-col="date"]').click(); // the row itself closes it too
  await expect(page.getByTestId('row-detail')).toHaveCount(0);

  // Sort by date, oldest first.
  await page.getByTestId('rows-search').fill('');
  await page.locator('button.sort[data-sort="date"]').click();
  const oldest = [...concerns].sort((a, b) => a.date - b.date)[0];
  await expect(page.getByTestId('concern-row').first().locator('[data-col="date"]')).toHaveText(dd(oldest.date));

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

test('select anything to filter: bars, chips and removable filter chips', async ({ page }) => {
  const check = guard(page);
  await openDashboard(page);

  // A theme's Filter button filters; selecting it again removes the filter.
  await page.getByTestId('theme-row').first().getByTestId('filter-theme-toggle').click();
  await expect(page.getByTestId('filter-chips')).toContainText('Concern theme: Attendance');
  await expect(page.getByTestId('theme-row').first().getByTestId('filter-theme-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('theme-row').first().getByTestId('filter-theme-toggle')).toBeFocused();
  await expect(page.getByTestId('more-filters')).toContainText('1');
  await page.getByTestId('theme-row').first().getByTestId('filter-theme-toggle').click();
  await expect(page.getByTestId('filter-chips')).toHaveCount(0);

  // A department chip on the Pupils tab filters, and the chip above the tabs removes it.
  await page.getByTestId('tab-pupils').click();
  const dept = kept[0];
  await page.getByTestId('pupil-row').locator('[data-col="departments"]').getByRole('button', { name: dept }).first().click();
  await expect(page.getByTestId('filter-department')).toHaveValue(dept);
  const inDept = concerns.filter((c) => c.department === dept);
  await expect(page.getByTestId('filter-status')).toContainText(`Showing ${inDept.length} of ${concerns.length} concerns.`);
  await page.getByTestId('remove-department').click();
  await expect(page.getByTestId('filter-department')).toHaveValue('');
  await expect(page.getByTestId('filter-preset')).toBeFocused();

  // Subject and level bars, teacher action and PT action bars all filter.
  await page.getByTestId('tab-departments').click();
  await page.getByTestId('chart-levels').locator('.bar-row').first().click();
  await expect(page.getByTestId('filter-chips')).toContainText('Level:');
  await page.getByTestId('chart-pt-action').locator('.bar-row').first().click();
  await expect(page.getByTestId('filter-chips')).toContainText('PT action:');
  await page.getByTestId('more-filters').click();
  await expect(page.getByTestId('filter-ptActionLabel')).not.toHaveValue('');
  await page.getByTestId('clear-filters').click();

  // Overview tiles take you to the list behind the number.
  await page.getByTestId('tab-overview').click();
  await page.getByTestId('ov-multi').click();
  await expect(page.getByTestId('pupil-filter')).toHaveValue('multi');
  await expect(page.getByTestId('pupil-count')).toHaveText(`${multiDept(concerns)} of ${distinct(concerns, (c) => c.candidateNumber)} pupils`);
  await page.getByTestId('tab-overview').click();
  await page.getByTestId('ov-awaiting').click();
  await expect(page.getByTestId('tab-followup')).toHaveAttribute('aria-selected', 'true');

  // Sorting the pupils by latest concern.
  await page.getByTestId('tab-pupils').click();
  await page.locator('#pupil-sort-latest').click();
  const latest = [...concerns].sort((a, b) => b.date - a.date)[0];
  await expect(page.getByTestId('pupil-row').first().locator('[data-col="latest"]'))
    .toHaveText(`${String(latest.date.getUTCDate()).padStart(2, '0')}/${String(latest.date.getUTCMonth() + 1).padStart(2, '0')}/${latest.date.getUTCFullYear()}`);
  await check();
});

test('teacher page: every concern from a teacher, by pupil, and back', async ({ page }) => {
  const check = guard(page);
  await openDashboard(page);
  await page.getByTestId('tab-departments').click();
  const link = page.getByTestId('concern-row').first().getByTestId('teacher-link');
  const teacher = await link.textContent();
  await link.click();
  await expect(page.getByTestId('teacher-name')).toHaveText(teacher);
  await expect(page.locator('#teacher-heading')).toBeFocused();
  const mine = concerns.filter((c) => c.teacher === teacher);
  await expect(page.getByTestId('tc-concerns')).toContainText(String(mine.length));
  await expect(page.getByTestId('tc-pupils')).toContainText(String(distinct(mine, (c) => c.candidateNumber)));
  await expect(page.getByTestId('teacher-group')).toHaveCount(distinct(mine, (c) => c.candidateNumber));
  await expect(page.getByTestId('teacher-row')).toHaveCount(mine.length);

  // A pupil opens their profile; Back returns to the teacher page and to that pupil.
  await page.getByTestId('teacher-group').first().getByTestId('pupil-link').click();
  await expect(page.getByTestId('profile')).toBeVisible();
  await page.getByTestId('profile-back').click();
  await expect(page.getByTestId('teacher')).toBeVisible();
  await expect(page.getByTestId('teacher-group').first().getByTestId('pupil-link')).toBeFocused();

  // Filter the dashboard to the teacher, then Escape returns to the tab and the link that opened the page.
  await page.getByTestId('teacher-filter').click();
  await expect(page.getByTestId('filter-teacher')).toHaveValue(teacher);
  await page.getByTestId('teacher-name').focus();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('all-rows')).toBeVisible();
  await expect(page.getByTestId('rows-count')).toHaveText(`${mine.length} rows`);
  await expect(page.locator(`[data-teacher="${teacher}"]`).first()).toBeFocused();

  // A teacher chip in a pupil profile opens the teacher page too.
  await page.getByTestId('concern-row').first().getByTestId('pupil-link').click();
  await page.getByTestId('pf-teachers').getByRole('button', { name: teacher }).click();
  await expect(page.getByTestId('teacher-name')).toHaveText(teacher);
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

test('department and theme pages: open from the Overview, dig in, and come back', async ({ page }) => {
  const check = guard(page);
  await openDashboard(page);
  const dept = kept[0];
  const mine = concerns.filter((c) => c.department === dept);
  const awaiting = mine.filter((c) => c.ptAction == null);

  // The department's name opens its page; focus moves to the heading.
  await glanceCard(page, dept).getByTestId('open-department').click();
  await expect(page.getByTestId('department-page')).toBeVisible();
  await expect(page.locator('#page-heading')).toBeFocused();
  await expect(page.getByTestId('page-name')).toHaveText(dept);
  await expect(page.getByTestId('tab-overview')).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByTestId('dp-concerns')).toContainText(String(mine.length));
  await expect(page.getByTestId('dp-pupils')).toContainText(String(distinct(mine, (c) => c.candidateNumber)));
  await expect(page.getByTestId('dp-teachers')).toContainText(String(distinct(mine, (c) => c.teacher)));
  await expect(page.getByTestId('dp-awaiting')).toContainText(String(awaiting.length));
  // Backlog by wait band, trend, teachers, subjects, levels, themes, then the concern rows (no escalation).
  const bandTotal = (await Promise.all(['old', 'mid', 'new'].map(async (b) => Number(await page.getByTestId(`page-band-${b}`).locator('.band-value').textContent())))).reduce((a, b) => a + b, 0);
  expect(bandTotal).toBe(awaiting.length);
  for (const id of ['page-trend', 'page-weeks', 'page-teachers', 'page-subjects', 'page-levels', 'page-themes', 'dp-repeat']) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByTestId('department-page')).not.toContainText('scalat');
  await expect(page.getByTestId('page-count')).toHaveText(`${mine.length} concerns`);
  await expect(page.getByTestId('page-row')).toHaveCount(Math.min(50, mine.length)); // 50 at a time
  await page.getByTestId('page-row').first().getByTestId('row-toggle').click();
  await expect(page.getByTestId('row-detail')).toHaveCount(1);

  // A teacher opens the teacher page; Back returns to the department page, on that teacher.
  const teacherBar = page.getByTestId('page-teachers').locator('.bar-row').first();
  const teacher = await teacherBar.getAttribute('data-teacher');
  await teacherBar.click();
  await expect(page.getByTestId('teacher-name')).toHaveText(teacher);
  await page.getByTestId('teacher-back').click();
  await expect(page.getByTestId('department-page')).toBeVisible();
  await expect(page.getByTestId('page-teachers').locator(`[data-teacher="${teacher}"]`)).toBeFocused();

  // A theme opens its page on top; Back (and Escape) step back one page at a time.
  await page.getByTestId('page-themes').locator('.bar-row', { hasText: 'Attendance' }).click();
  await expect(page.getByTestId('theme-page')).toBeVisible();
  await expect(page.locator('#page-heading')).toBeFocused();
  const attendance = concerns.filter((c) => themesOf(c.concern).includes('Attendance'));
  await expect(page.getByTestId('tp-concerns')).toContainText(String(attendance.length));
  await expect(page.getByTestId('tp-departments')).toContainText(String(distinct(attendance, (c) => c.department)));
  await expect(page.getByTestId('page-departments').locator('.bar-row')).toHaveCount(distinct(attendance, (c) => c.department));
  await expect(page.getByTestId('page-dept-share')).toContainText(dept);
  await page.getByTestId('page-back').click();
  await expect(page.getByTestId('department-page')).toBeVisible();
  await expect(page.getByTestId('page-themes').locator('[data-page="theme:Attendance"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('dept-glance')).toBeVisible();
  await expect(glanceCard(page, dept).getByTestId('open-department')).toBeFocused();

  // The page follows the filters (but not a filter for another department), and can filter the dashboard itself.
  await page.getByTestId('more-filters').click();
  await page.getByTestId('filter-from').fill('2026-10-01');
  await page.getByTestId('filter-to').fill('2026-10-31');
  await page.getByTestId('filter-to').blur();
  await page.getByTestId('theme-row').first().getByTestId('open-theme').click();
  await page.getByTestId('page-departments').locator(`[data-page="department:${dept}"]`).click();
  await page.getByTestId('filter-department').selectOption(kept[1]);
  const october = mine.filter((c) => c.date >= new Date(Date.UTC(2026, 9, 1)) && c.date <= new Date(Date.UTC(2026, 9, 31)));
  await expect(page.getByTestId('dp-concerns')).toContainText(String(october.length));
  await expect(page.getByTestId('department-page')).toContainText('Following your filters: Dates:');
  await page.getByTestId('page-filter').click();
  await expect(page.getByTestId('filter-department')).toHaveValue(dept);
  await expect(page.getByTestId('page-filter')).toHaveAttribute('aria-pressed', 'true');

  // A wait band takes you to Follow-up for the department.
  await page.getByTestId('clear-filters').click();
  await page.getByTestId('page-band-old').click();
  await expect(page.getByTestId('tab-followup')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('filter-department')).toHaveValue(dept);
  await expect(page.getByTestId('band-old')).toHaveAttribute('aria-pressed', 'true');
  // Choosing a tab from a page closes it.
  await page.getByTestId('tab-overview').click();
  await glanceCard(page, dept).getByTestId('open-department').click();
  await page.getByTestId('tab-pupils').click();
  await expect(page.getByTestId('department-page')).toHaveCount(0);
  await expect(page.getByTestId('tab-pupils')).toBeFocused();
  await check();
});
