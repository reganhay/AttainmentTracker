/**
 * Stage 5b: the counts-only summary for printed reports.
 */
import { describe, expect, it } from 'vitest';
import { HEADERS } from '../../tools/make_fake_workbook.mjs';
import { autoMapColumns } from '../../src/ingest/headers.js';
import { combineSheets } from '../../src/model/concerns.js';
import { NOT_GIVEN, OTHER_VALUE, summaryReport } from '../../src/print/summary.js';

// Fake candidate numbers built at runtime so no 9-digit literal sits in the source.
const cn = (n) => `1${String(n).padStart(8, '0')}`;
const d = (y, m, day) => new Date(Date.UTC(y, m - 1, day));
const MAPPING = autoMapColumns(HEADERS).mapping;
const raw = (over = {}) => {
  const base = [cn(1), 'Alex', 'Fakename', 'Computing', 'N5', 'A Teacher', 'No', 'Poor attendance', d(2026, 9, 1), 'Home Contacted', 'secret teacher note', 'None', 'secret PT note'];
  for (const [i, v] of Object.entries(over)) base[i] = v;
  return base;
};
const sheet = (name, rows) => ({ name, data: [['Title'], [], HEADERS, ...rows], headerIndex: 2, mapping: MAPPING });

const rows = combineSheets([
  sheet('Technologies', [
    raw(),
    raw({ 3: 'CDT', 4: 'Higher', 7: 'Poor behaviour', 8: d(2026, 11, 8), 11: null }),
    raw({ 0: cn(2), 1: 'Bailey', 2: 'Testperson', 5: 'B Teacher', 9: 'Phoned Mrs Realname at home' }),
  ]),
  sheet('Languages', [
    raw({ 3: 'French', 4: 'N4', 8: null, 11: 'Spoke to Bailey Testperson' }),
    raw({ 0: cn(3), 1: 'Casey', 2: 'Madeup', 3: 'French', 4: 'Level 9', 7: 'Homework' }),
  ]),
  sheet('Sciences', [
    raw({ 3: 'Physics', 4: null }),
  ]),
]);

const section = (r, id) => r.sections.find((s) => s.id === id);
const asMap = (s) => Object.fromEntries(s.rows.map(([k, ...n]) => [k, n]));

describe('counts-only summary', () => {
  const report = summaryReport(rows);

  it('gives the headline counts', () => {
    expect(Object.fromEntries(report.headline.map((x) => [x.label, x.value]))).toEqual({
      Concerns: 6,
      Pupils: 3,
      'Pupils with concerns in more than one department': 1,
      'Pupils with concerns in three or more departments': 1,
      'Concerns awaiting PT action': 1,
    });
  });

  it('splits departments by concern type, with awaiting PT and pupils, in sheet order', () => {
    const s = section(report, 'departments');
    expect(s.columns).toEqual(['Poor attendance', 'Poor behaviour', 'Other', 'Total', 'Awaiting PT action', 'Pupils']);
    expect(s.rows.map((r) => r[0])).toEqual(['Technologies', 'Languages', 'Sciences']);
    expect(asMap(s).Technologies).toEqual([2, 1, 0, 3, 1, 2]);
    expect(asMap(s).Languages).toEqual([1, 0, 1, 2, 0, 2]);
  });

  it('keeps levels in order and folds unknown values into "Other value"', () => {
    const levels = section(report, 'levels');
    expect(levels.rows.map((r) => r[0])).toEqual(['N4', 'N5', 'Higher', OTHER_VALUE, NOT_GIVEN]);
    const actions = asMap(section(report, 'teacher-action'));
    expect(actions[OTHER_VALUE]).toEqual([1]);
    expect(asMap(section(report, 'pt-action'))[OTHER_VALUE]).toEqual([1]);
    expect(asMap(section(report, 'pt-action'))['Awaiting PT']).toEqual([1]);
  });

  it('counts by month, filling empty months, with undated rows last', () => {
    expect(section(report, 'months').rows).toEqual([
      ['September 2026', 4], ['October 2026', 0], ['November 2026', 1], ['No date', 1],
    ]);
  });

  it('holds no names, candidate numbers, notes or teacher names', () => {
    const text = JSON.stringify(report);
    for (const v of ['Alex', 'Fakename', 'Bailey', 'Testperson', 'Casey', 'Madeup', 'Realname', 'A Teacher', 'B Teacher', 'secret', cn(1), cn(2), cn(3)]) {
      expect(text).not.toContain(v);
    }
    expect(text).not.toMatch(/\d{9}/);
    for (const s of report.sections) for (const r of s.rows) for (const n of r.slice(1)) expect(Number.isInteger(n)).toBe(true);
  });

  it('works with no rows', () => {
    const empty = summaryReport([]);
    expect(empty.headline.every((x) => x.value === 0)).toBe(true);
    expect(empty.sections.every((s) => s.rows.length === 0)).toBe(true);
  });
});
