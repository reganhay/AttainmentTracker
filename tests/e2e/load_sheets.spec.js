import { test, expect } from '@playwright/test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateDataset, writeWorkbook } from '../../tools/make_fake_workbook.mjs';

const URL = pathToFileURL(resolve('dist/AttainmentDashboard.html')).href;
const FIXTURE = resolve('tests/fixtures/attainment_log_FAKE.xlsx');
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

let dir;
let generated;
let dataset;

test.beforeAll(async () => {
  if (!existsSync(resolve('dist/AttainmentDashboard.html'))) throw new Error('Run "npm run build" first.');
  dir = mkdtempSync(join(tmpdir(), 'attainment-e2e-'));
  dataset = generateDataset({ seed: 9, departments: 4, rowsPerSheet: 30 });
  generated = join(dir, 'generated_FAKE.xlsx');
  await writeWorkbook(dataset, generated);
});
test.afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

/** Fails the test on any network request, page error or storage use. */
function guard(page) {
  const problems = [];
  page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) problems.push(`request ${r.url()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console ${m.text()}`); });
  return async () => {
    const storage = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }));
    expect(storage).toEqual({ local: 0, session: 0, cookie: '' });
    expect(problems).toEqual([]);
  };
}

const rowFor = (page, name) => page.locator(`[data-testid="sheet-row"][data-sheet="${name}"]`);
const checkbox = (page, name) => page.getByRole('checkbox', { name: `Include sheet ${name}`, exact: true });

test('loads the fixture with the file picker and lists its sheets', async ({ page }) => {
  const check = guard(page);
  await page.goto(URL);
  await page.getByTestId('file-input').setInputFiles(FIXTURE);

  await expect(page.getByTestId('file-summary')).toContainText('attainment_log_FAKE.xlsx: 3 sheets, 3 department sheets found.');
  await expect(page.getByTestId('sheet-row')).toHaveCount(3);
  await expect(rowFor(page, 'Technologies')).toContainText('Row 3');
  await expect(rowFor(page, 'Technologies')).toContainText('Technologies Attainment Log');
  await expect(page.getByTestId('selection-count')).toHaveText('3 of 3 sheets included');

  // Department-only workflow.
  await page.getByTestId('only-select').selectOption('Languages');
  await page.getByRole('button', { name: 'Only this department' }).click();
  await expect(page.getByTestId('selection-count')).toHaveText('1 of 3 sheets included');
  await expect(checkbox(page, 'Languages')).toBeChecked();
  await expect(checkbox(page, 'Technologies')).not.toBeChecked();

  await expect(page.getByTestId('only-select')).toHaveValue('Languages');

  await page.getByTestId('continue').click();
  await expect(page.getByTestId('header-summary-row')).toHaveCount(1);
  await expect(page.getByTestId('header-summary-row')).toContainText('Languages');
  await check();
});

test('detects non-department and hidden sheets and lets the user override', async ({ page }) => {
  const check = guard(page);
  await page.goto(URL);
  await page.getByTestId('file-input').setInputFiles(generated);

  const key = dataset.answerKey;
  await expect(page.getByTestId('sheet-row')).toHaveCount(key.sheetNames.length);
  for (const s of key.departmentSheets) {
    await expect(checkbox(page, s.name)).toBeChecked();
    await expect(rowFor(page, s.name)).toContainText(`Row ${s.headerRow}`);
  }
  for (const name of key.otherSheets) {
    await expect(checkbox(page, name)).not.toBeChecked();
    // The blank template has the log's header row, but only a department's name gets a sheet ticked.
    await expect(rowFor(page, name)).toContainText(name === 'Template' ? 'Not a department (has log columns)' : 'Not a department sheet');
  }
  await expect(rowFor(page, 'Template')).toContainText('Row 2');
  await checkbox(page, 'Template').check();
  await expect(page.getByTestId('override-warning')).toContainText('Template is not one of the departments');
  await checkbox(page, 'Template').uncheck();
  await expect(rowFor(page, 'Lookups')).toContainText('Hidden');
  await expect(rowFor(page, 'Technologies')).not.toContainText('Hidden');

  // Exclude a department, include a non-department sheet (with a warning).
  await checkbox(page, 'Technologies').uncheck();
  await checkbox(page, 'Class List').check();
  await expect(page.getByTestId('override-warning')).toContainText("Class List doesn't look like an attainment log");
  await expect(page.getByTestId('selection-count')).toHaveText(`4 of ${key.sheetNames.length} sheets included`);

  await page.getByRole('button', { name: 'Select all departments' }).click();
  await expect(page.getByTestId('selection-count')).toHaveText(`4 of ${key.sheetNames.length} sheets included`);
  await expect(checkbox(page, 'Class List')).not.toBeChecked();
  await expect(page.getByTestId('override-warning')).toHaveCount(0);

  // Nothing selected: can't continue.
  for (const s of key.departmentSheets) await checkbox(page, s.name).uncheck();
  await expect(page.getByTestId('continue')).toBeDisabled();

  // Closing the file returns to the start with nothing kept.
  await page.getByTestId('reset').click();
  await expect(page.getByTestId('dropzone')).toBeVisible();
  await expect(page.getByTestId('sheet-row')).toHaveCount(0);
  await check();
});

test('accepts a workbook dropped onto the drop zone', async ({ page }) => {
  const check = guard(page);
  await page.goto(URL);
  const b64 = readFileSync(FIXTURE).toString('base64');
  const dt = await page.evaluateHandle(({ b64, type }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const t = new DataTransfer();
    t.items.add(new File([bytes], 'dropped_FAKE.xlsx', { type }));
    return t;
  }, { b64, type: XLSX_MIME });
  await page.getByTestId('dropzone').dispatchEvent('drop', { dataTransfer: dt });
  await expect(page.getByTestId('file-summary')).toContainText('dropped_FAKE.xlsx: 3 sheets');
  await check();
});

test('shows a clear error for the wrong kind of file', async ({ page }) => {
  await page.goto(URL);
  const notes = join(dir, 'notes.txt');
  writeFileSync(notes, 'not a workbook');
  await page.getByTestId('file-input').setInputFiles(notes);
  await expect(page.getByTestId('load-error')).toHaveText('Please choose an Excel workbook (.xlsx).');

  const broken = join(dir, 'broken_FAKE.xlsx');
  writeFileSync(broken, 'PK definitely not a zip');
  await page.getByTestId('file-input').setInputFiles(broken);
  await expect(page.getByTestId('load-error')).toContainText('not a readable Excel workbook');
  await expect(page.getByTestId('dropzone')).toBeVisible();
});

test('keeps keyboard focus on a checkbox after toggling it', async ({ page }) => {
  await page.goto(URL);
  await page.getByTestId('file-input').setInputFiles(FIXTURE);
  const box = checkbox(page, 'Technologies');
  await box.focus();
  await page.keyboard.press('Space');
  await expect(box).not.toBeChecked();
  await expect(box).toBeFocused();
  await page.keyboard.press('Space');
  await expect(box).toBeChecked();
});
