import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readExcelFile from 'read-excel-file/node';
import { generateDataset, writeWorkbook, HEADERS } from '../../tools/make_fake_workbook.mjs';
import { loadWorkbook } from '../../src/ingest/loadWorkbook.js';
import { includedSheets, listSheets } from '../../src/ingest/sheets.js';
import { autoMapColumns, initialHeaderConfig } from '../../src/ingest/headers.js';
import { combineSheets } from '../../src/model/concerns.js';
import { buildModel } from '../../src/model/index.js';
import { sessionFor } from '../../src/model/quality.js';
import {
  applyFilters, describeFilters, emptyFilters, filterOptions, hasFilters, matchingPreset, presetRange,
} from '../../src/dashboard/filters.js';
import {
  byFieldAndType, concernsPerWeek, countBy, followUpRows, headline, OTHER, pupilRows, pupilTimeline,
  searchConcerns, sortRows, weekStart,
} from '../../src/dashboard/aggregate.js';
import { displayName, sortName } from '../../src/dashboard/privacy.js';
import { niceTicks } from '../../src/views/charts.js';

// Fake candidate numbers built at runtime so no 9-digit literal sits in the source.
const cn = (n) => `1${String(n).padStart(8, '0')}`;
const d = (y, m, day) => new Date(Date.UTC(y, m - 1, day));
const MAPPING = autoMapColumns(HEADERS).mapping;
const raw = (over = {}) => {
  const base = [cn(1), 'Alex', 'Fakename', 'Computing', 'N5', 'A Teacher', 'No', 'Poor attendance', d(2026, 9, 1), 'Home Contacted', 'note', 'None', null];
  for (const [i, v] of Object.entries(over)) base[i] = v;
  return base;
};
const sheet = (name, rows) => ({ name, data: [['Title'], [], HEADERS, ...rows], headerIndex: 2, mapping: MAPPING });

const rows = combineSheets([
  sheet('Technologies', [
    raw(),                                                                       // row 4
    raw({ 3: 'CDT', 4: 'Higher', 7: 'Poor behaviour', 8: d(2026, 9, 8), 11: null }), // row 5
    raw({ 0: cn(2), 1: 'Bailey', 5: 'B Teacher', 8: d(2026, 10, 5), 6: 'Yes' }),  // row 6
  ]),
  sheet('Languages', [
    raw({ 3: 'French', 4: 'N4', 5: 'I Teacher', 8: d(2026, 9, 2), 11: null }),   // row 4
    raw({ 3: 'French', 4: 'N4', 5: 'I Teacher', 7: 'Homework', 8: null }),       // row 5
  ]),
  sheet('Sciences', [
    raw({ 3: 'Physics', 5: 'L Teacher', 8: d(2026, 11, 2), 12: 'Spoke with learner' }),
  ]),
]);

describe('filters', () => {
  it('filters by every field and by date range', () => {
    expect(applyFilters(rows, emptyFilters())).toHaveLength(6);
    expect(applyFilters(rows, { ...emptyFilters(), department: 'Languages' }).map((c) => c.id)).toEqual(['Languages!4', 'Languages!5']);
    expect(applyFilters(rows, { ...emptyFilters(), level: 'N4', subject: 'French' })).toHaveLength(2);
    expect(applyFilters(rows, { ...emptyFilters(), previousConcern: 'Yes' }).map((c) => c.id)).toEqual(['Technologies!6']);
    expect(applyFilters(rows, { ...emptyFilters(), concern: 'Poor behaviour' }).map((c) => c.id)).toEqual(['Technologies!5']);
    // A date range leaves out undated rows; both ends are included.
    expect(applyFilters(rows, { ...emptyFilters(), from: '2026-09-02', to: '2026-10-05' }).map((c) => c.id))
      .toEqual(['Technologies!5', 'Technologies!6', 'Languages!4']);
  });

  it('offers choices narrowed by the other filters, with counts', () => {
    const all = filterOptions(rows, emptyFilters());
    expect(all.department.map((o) => o.value)).toEqual(['Technologies', 'Languages', 'Sciences']); // sheet order
    expect(all.level.map((o) => o.value)).toEqual(['N4', 'N5', 'Higher']); // level order
    const tech = filterOptions(rows, { ...emptyFilters(), department: 'Technologies' });
    expect(tech.subject).toEqual([{ value: 'CDT', count: 1 }, { value: 'Computing', count: 2 }]);
    // The department list itself is not narrowed by the department choice.
    expect(tech.department).toHaveLength(3);
    // A choice with no rows left still shows, with 0.
    const odd = filterOptions(rows, { ...emptyFilters(), department: 'Sciences', subject: 'French' });
    expect(odd.subject).toContainEqual({ value: 'French', count: 0 });
  });

  it('works out date presets and recognises them', () => {
    const today = d(2026, 12, 8);
    const session = sessionFor(2026);
    expect(presetRange('7', today, session)).toEqual({ from: '2026-12-02', to: '2026-12-08' });
    expect(presetRange('session', today, session)).toEqual({ from: '2026-08-01', to: '2027-07-31' });
    expect(presetRange('all', today, session)).toEqual({ from: '', to: '' });
    expect(matchingPreset({ from: '2026-11-09', to: '2026-12-08' }, today, session)).toBe('30');
    expect(matchingPreset({ from: '2026-11-01', to: '' }, today, session)).toBe('custom');
  });

  it('describes the active filters', () => {
    expect(hasFilters(emptyFilters())).toBe(false);
    expect(describeFilters({ ...emptyFilters(), department: 'Languages', from: '2026-09-01' })).toBe('Dates: 2026-09-01 to end; Department: Languages');
  });
});

describe('aggregates', () => {
  it('headline counts', () => {
    expect(headline(rows)).toEqual({ concerns: 6, pupils: 2, multiDepartmentPupils: 1, awaitingPt: 2 });
    expect(headline([])).toEqual({ concerns: 0, pupils: 0, multiDepartmentPupils: 0, awaitingPt: 0 });
  });

  it('counts concerns per week (Monday start), filling empty weeks', () => {
    expect(weekStart(d(2026, 9, 6))).toEqual(d(2026, 8, 31)); // Sunday -> previous Monday
    expect(weekStart(d(2026, 9, 7))).toEqual(d(2026, 9, 7));
    const weeks = concernsPerWeek(rows);
    expect(weeks[0]).toEqual({ week: d(2026, 8, 31), count: 2 });
    expect(weeks.at(-1)).toEqual({ week: d(2026, 11, 2), count: 1 });
    expect(weeks).toHaveLength(10);
    expect(weeks.reduce((n, w) => n + w.count, 0)).toBe(5); // the undated row is left out
    expect(concernsPerWeek([])).toEqual([]);
  });

  it('splits counts by concern type, folding unknown types into Other', () => {
    const byDept = byFieldAndType(rows, (c) => c.department, { order: ['Technologies', 'Languages', 'Sciences'] });
    expect(byDept.map((r) => r.key)).toEqual(['Technologies', 'Languages', 'Sciences']);
    expect(byDept[0]).toEqual({ key: 'Technologies', total: 3, parts: { 'Poor attendance': 2, 'Poor behaviour': 1 } });
    expect(byDept[1].parts).toEqual({ 'Poor attendance': 1, [OTHER]: 1 });
    const byLevel = byFieldAndType(rows, (c) => c.level, { order: 'level' });
    expect(byLevel.map((r) => r.key)).toEqual(['N4', 'N5', 'Higher']);
    expect(byFieldAndType(rows, (c) => c.subject).map((r) => [r.key, r.total])[0]).toEqual(['Computing', 2]);
  });

  it('counts by field with a fixed order and blanks named', () => {
    expect(countBy(rows, (c) => c.ptActionLabel, { order: ['None', 'Awaiting PT'] })).toEqual([{ key: 'None', count: 4 }, { key: 'Awaiting PT', count: 2 }]);
    expect(countBy(rows, (c) => (c.date ? 'dated' : null))).toEqual([{ key: 'dated', count: 5 }, { key: 'Not given', count: 1 }]);
  });

  it('lists pupils with flags for three or more departments and repeat concerns', () => {
    const list = pupilRows(rows);
    expect(list.map((p) => p.candidateNumber)).toEqual([cn(1), cn(2)]);
    expect(list[0]).toMatchObject({ concernCount: 5, departments: ['Languages', 'Sciences', 'Technologies'], threePlus: true, repeat: true });
    expect(list[1]).toMatchObject({ concernCount: 1, threePlus: false, repeat: true }); // Previous Concern = Yes
    expect(pupilRows(rows.filter((c) => c.department === 'Languages'))[0]).toMatchObject({ repeat: true, threePlus: false }); // two French concerns
    expect(pupilRows(rows.filter((c) => c.department === 'Technologies'))[0]).toMatchObject({ repeat: false }); // Computing and CDT
  });

  it('lists concerns awaiting PT action, oldest first, with days waiting', () => {
    const list = followUpRows(rows, d(2026, 12, 8));
    expect(list.map((c) => [c.id, c.daysWaiting])).toEqual([['Languages!4', 97], ['Technologies!5', 91]]);
  });

  it('gives one pupil\'s timeline across departments, undated last', () => {
    expect(pupilTimeline(rows, cn(1)).map((c) => c.id))
      .toEqual(['Technologies!4', 'Languages!4', 'Technologies!5', 'Sciences!4', 'Languages!5']);
  });

  it('searches visible fields, leaving out names when masked and notes when hidden', () => {
    expect(searchConcerns(rows, 'bailey')).toHaveLength(1);
    expect(searchConcerns(rows, 'bailey', { includeNames: false })).toHaveLength(0);
    expect(searchConcerns(rows, 'spoke with')).toHaveLength(1);
    expect(searchConcerns(rows, 'spoke with', { includeNotes: false })).toHaveLength(0);
    expect(searchConcerns(rows, 'awaiting')).toHaveLength(2);
    expect(searchConcerns(rows, '  ')).toHaveLength(6);
  });

  it('sorts by date and level in their real order, blanks last', () => {
    expect(sortRows(rows, 'date').map((c) => c.id).at(-1)).toBe('Languages!5');
    expect(sortRows(rows, 'date', 'desc').map((c) => c.id)).toEqual(['Sciences!4', 'Technologies!6', 'Technologies!5', 'Languages!4', 'Technologies!4', 'Languages!5']);
    expect(sortRows(rows, 'level').map((c) => c.level)).toEqual(['N4', 'N4', 'N5', 'N5', 'N5', 'Higher']);
  });
});

describe('privacy helpers', () => {
  it('masks names to initials', () => {
    expect(displayName({ knownAs: 'Alex', surname: 'Fakename' }, false)).toBe('Alex Fakename');
    expect(displayName({ knownAs: 'alex', surname: 'Fakename' }, true)).toBe('A. F.');
    expect(displayName({ knownAs: null, surname: null }, true)).toBe('Name not given');
    expect(sortName({ knownAs: 'Alex', surname: 'Fakename' }, false)).toBe('Fakename, Alex');
    expect(sortName({ knownAs: 'Alex', surname: 'Fakename' }, true)).toBe('A. F.');
  });
});

describe('chart axis', () => {
  it('rounds the axis to clean steps', () => {
    expect(niceTicks(26)).toEqual([0, 10, 20, 30]);
    expect(niceTicks(4)).toEqual([0, 1, 2, 3, 4]);
    expect(niceTicks(1)).toEqual([0, 1]);
    expect(niceTicks(0)).toEqual([0, 1]);
    expect(niceTicks(130)).toEqual([0, 50, 100, 150]);
  });
});

describe('the dashboard on a generated workbook', () => {
  let dir;
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'attainment-dash-')); });
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

  it('department filter totals add up and match the generator', async () => {
    const ds = generateDataset({ seed: 5, departments: 4, rowsPerSheet: 70, pupils: 60 });
    const path = join(dir, 'dash_FAKE.xlsx');
    await writeWorkbook(ds, path);
    const wb = await loadWorkbook(new Uint8Array(readFileSync(path)), 'dash_FAKE.xlsx', (b) => readExcelFile(Buffer.from(b)));
    const model = buildModel(includedSheets(listSheets(wb.sheets)).map((s) => {
      const data = wb.sheets.find((x) => x.name === s.name).data;
      const { headerIndex, mapping } = initialHeaderConfig(data);
      return { name: s.name, data, headerIndex, mapping };
    }));
    let total = 0;
    for (const s of ds.answerKey.departmentSheets) {
      const part = applyFilters(model.concerns, { ...emptyFilters(), department: s.name });
      expect(part).toHaveLength(s.rowCount);
      expect(headline(part).pupils).toBe(new Set(ds.concerns.filter((c) => c.department === s.name).map((c) => c.candidateNumber)).size);
      total += part.length;
    }
    expect(total).toBe(ds.answerKey.concernCount);
    expect(headline(model.concerns).awaitingPt).toBe(ds.answerKey.awaitingPt);
    expect(followUpRows(model.concerns, d(2026, 12, 8))).toHaveLength(ds.answerKey.awaitingPt);
    expect(concernsPerWeek(model.concerns).reduce((n, w) => n + w.count, 0)).toBe(ds.answerKey.concernCount);
  });
});
