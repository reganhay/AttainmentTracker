/**
 * What real attainment logs look like, found in the first test run:
 * template rows prepared for teachers (#N/A name lookups, empty drop-downs),
 * a typed-in Attainment Concern column, and the odd impossible date.
 * All data here is invented.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readExcelFile from 'read-excel-file/node';
import { generateDataset, writeWorkbook, HEADERS } from '../../tools/make_fake_workbook.mjs';
import { loadWorkbook } from '../../src/ingest/loadWorkbook.js';
import { includedSheets, listSheets, rowKind } from '../../src/ingest/sheets.js';
import { autoMapColumns, initialHeaderConfig } from '../../src/ingest/headers.js';
import { isBlankCell, parseDateCell } from '../../src/ingest/values.js';
import { validateSheet } from '../../src/ingest/validate.js';
import { buildModel } from '../../src/model/index.js';
import { combineSheets } from '../../src/model/concerns.js';
import { groupSignals } from '../../src/dashboard/signals.js';
import { applyFilters, emptyFilters, filterOptions } from '../../src/dashboard/filters.js';
import { concernsAreFixedList, countThemes, themesOf } from '../../src/dashboard/themes.js';
import { summaryReport } from '../../src/print/summary.js';

const cn = (n) => `1${String(n).padStart(8, '0')}`;
const d = (y, m, day) => new Date(Date.UTC(y, m - 1, day));
const MAPPING = autoMapColumns(HEADERS).mapping;
const raw = (over = {}) => {
  const base = [cn(1), 'Alex', 'Fakename', 'Computing', 'N5', 'A Teacher', 'No', 'Non-attender', d(2026, 9, 1), 'Home Contacted', 'note', 'None', null];
  for (const [i, v] of Object.entries(over)) base[i] = v;
  return base;
};
const sheet = (name, rows) => ({ name, data: [['Title'], [], HEADERS, ...rows], headerIndex: 2, mapping: MAPPING });

describe('cells and rows', () => {
  it('treats formula errors such as #N/A as empty', () => {
    for (const v of ['#N/A', ' #n/a ', '#REF!', '#VALUE!', '#DIV/0!', '#NAME?']) expect(isBlankCell(v)).toBe(true);
    expect(isBlankCell('N/A')).toBe(false);
    expect(isBlankCell('#1 priority')).toBe(false);
  });

  it('rejects impossible years instead of charting them', () => {
    expect(parseDateCell(d(206, 9, 15))).toBeNull();
    expect(parseDateCell('15/09/0206')).toBeNull();
    expect(parseDateCell(d(2206, 9, 15))).toBeNull();
    expect(parseDateCell('15/09/2026').date).toEqual(d(2026, 9, 15));
    expect(parseDateCell('15/09/26').date).toEqual(d(2026, 9, 15));
  });

  it('sorts rows into concerns, unlinked rows, template rows and blanks', () => {
    const kind = (row) => rowKind(row, MAPPING);
    expect(kind(raw())).toBe('concern');
    expect(kind([])).toBe('blank');
    expect(kind([null, '#N/A', '#N/A', null, null, null, null, null, null, null, null, null, null])).toBe('blank');
    expect(kind([null, '#N/A', '#N/A', 'Computing', 'N5', 'A Teacher', 'No'])).toBe('template');
    expect(kind(raw({ 0: null }))).toBe('unlinked'); // a concern typed in, but no candidate number
    expect(kind([null, null, null, null, null, null, null, null, null, null, 'note only'])).toBe('unlinked');
    expect(kind(raw({ 0: '1234' }))).toBe('unlinked');
  });
});

describe('concern themes', () => {
  it('groups typed wording into themes, one concern can mention several', () => {
    expect(themesOf('Non-attender')).toEqual(['Attendance']);
    expect(themesOf('not been seen since October')).toEqual(['Attendance']);
    expect(themesOf('Patchy attendence, poor N4 skills practice reults')).toEqual(['Attendance', 'Results & assessments']);
    expect(themesOf('Lack of application, poor homework record')).toEqual(['Effort & engagement']);
    expect(themesOf('Struggling with the Higher course')).toEqual(['Coping with the course']);
    expect(themesOf('Disruptive in class')).toEqual(['Behaviour']);
    expect(themesOf('Parent meeting requested')).toEqual(['Other']);
    expect(themesOf(null)).toEqual(['Not given']);
    expect(themesOf('  ')).toEqual(['Not given']);
  });

  it('puts the fixed list values in their obvious themes', () => {
    expect(themesOf('Poor attendance')).toEqual(['Attendance']);
    expect(themesOf('Poor behaviour')).toEqual(['Behaviour']);
    expect(themesOf('Poor test results')).toEqual(['Results & assessments']);
  });

  it('tells a fixed-list column from a typed one', () => {
    const fixed = combineSheets([sheet('A', [raw({ 7: 'Poor attendance' }), raw({ 7: 'Poor behaviour' }), raw({ 7: null })])]);
    const typed = combineSheets([sheet('A', [raw({ 7: 'Non-attender' }), raw({ 7: 'Poor behaviour' }), raw({ 7: 'late a lot' })])]);
    expect(concernsAreFixedList(fixed)).toBe(true);
    expect(concernsAreFixedList(typed)).toBe(false);
    expect(concernsAreFixedList([])).toBe(false);
  });

  it('counts, filters and offers themes', () => {
    const rows = combineSheets([sheet('A', [
      raw({ 7: 'Non-attender' }), raw({ 7: 'poor attendance and test results' }), raw({ 7: null }), raw({ 7: 'Disruptive' }),
    ])]);
    expect(countThemes(rows)).toEqual([
      { key: 'Attendance', total: 2 }, { key: 'Behaviour', total: 1 }, { key: 'Results & assessments', total: 1 }, { key: 'Not given', total: 1 },
    ]);
    expect(applyFilters(rows, { ...emptyFilters(), theme: 'Attendance' }).map((c) => c.id)).toEqual(['A!4', 'A!5']);
    expect(filterOptions(rows, emptyFilters()).theme.map((o) => `${o.value} ${o.count}`))
      .toEqual(['Attendance 2', 'Behaviour 1', 'Results & assessments 1', 'Not given 1']);
  });
});

describe('departments at a glance (PT signals)', () => {
  it('counts concerns, pupils, awaiting PT action and the oldest wait', () => {
    const rows = combineSheets([
      sheet('Technologies', [raw({ 11: null, 8: d(2026, 11, 1) }), raw({ 0: cn(2), 11: null, 8: d(2026, 11, 20) }), raw()]),
      sheet('Languages', [raw()]),
    ]);
    const { groups } = groupSignals(rows, (c) => [c.department], { today: d(2026, 12, 1), order: ['Technologies', 'Languages'] });
    expect(groups.map((g) => ({ department: g.key, concerns: g.concerns, pupils: g.pupils, awaiting: g.awaiting, oldestWaitingDays: g.oldestDays, bands: g.bands }))).toEqual([
      { department: 'Technologies', concerns: 3, pupils: 2, awaiting: 2, oldestWaitingDays: 30, bands: { old: 1, mid: 0, new: 1, nodate: 0 } },
      { department: 'Languages', concerns: 1, pupils: 1, awaiting: 0, oldestWaitingDays: null, bands: { old: 0, mid: 0, new: 0, nodate: 0 } },
    ]);
  });
});

describe('a log like the school’s, generated', () => {
  let dir;
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'attainment-real-')); });
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

  it('skips template rows, counts only real concerns, and summarises typed concerns by theme', async () => {
    const ds = generateDataset({ seed: 77, departments: 3, rowsPerSheet: 40, pupils: 40, templateRows: 300, typedConcerns: true, edgeCases: false });
    const path = join(dir, 'real_like_FAKE.xlsx');
    await writeWorkbook(ds, path);
    const wb = await loadWorkbook(new Uint8Array(readFileSync(path)), 'real_like_FAKE.xlsx', (b) => readExcelFile(Buffer.from(b)));
    const listed = listSheets(wb.sheets);
    for (const s of ds.answerKey.departmentSheets) expect(listed.find((x) => x.name === s.name).dataRows).toBe(s.rowCount);

    const sheets = includedSheets(listed).map((s) => {
      const data = wb.sheets.find((x) => x.name === s.name).data;
      const { headerIndex, mapping } = initialHeaderConfig(data);
      return { name: s.name, data, headerIndex, mapping };
    });
    const report = validateSheet(sheets[0].data, sheets[0].headerIndex, sheets[0].mapping);
    expect(report.rowsRead).toBe(40);
    expect(report.candidate.missing).toEqual([]);

    const model = buildModel(sheets);
    expect(model.concerns).toHaveLength(ds.answerKey.concernCount);
    expect(model.quality.unlinked).toEqual([]);
    expect(model.concerns.filter((c) => c.awaitingPt)).toHaveLength(ds.answerKey.awaitingPt);
    expect(concernsAreFixedList(model.concerns)).toBe(false);

    const summary = summaryReport(model.concerns);
    const depts = summary.sections.find((s) => s.id === 'departments');
    expect(depts.title).toBe('Concerns by department');
    expect(depts.columns).toEqual(['Total', 'Awaiting PT action', 'Pupils']);
    const themes = summary.sections.find((s) => s.id === 'themes');
    expect(themes.rows.map((r) => r[0])).toContain('Attendance');
    expect(themes.rows.find((r) => r[0] === 'Not given')[1]).toBe(model.concerns.filter((c) => !c.concern).length);
  });
});
