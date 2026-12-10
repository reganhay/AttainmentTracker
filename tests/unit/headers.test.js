import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readExcelFile from 'read-excel-file/node';
import {
  generateDataset, writeWorkbook, HEADERS, LEVELS, CONCERNS, TEACHER_ACTIONS, PT_ACTIONS,
} from '../../tools/make_fake_workbook.mjs';
import {
  autoMapColumns, columnIndex, columnLetter, headerChoices, initialHeaderConfig, suggestHeaderRow, withHeaderRow, withMapping,
} from '../../src/ingest/headers.js';
import { CATEGORIES, canonicalCategory, normaliseCandidateNumber, parseDateCell } from '../../src/ingest/values.js';
import { reportLevel, validateSheet } from '../../src/ingest/validate.js';
import { listSheets } from '../../src/ingest/sheets.js';
import {
  applyProfile, buildProfile, parseProfile, profileToText, ProfileError, PROFILE_KIND, validateProfile,
} from '../../src/settings/profile.js';

let dir;
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'attainment-headers-')); });
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

// Fake candidate numbers built at runtime so no 9-digit literal sits in the source.
const cn = (n) => `1${String(n).padStart(8, '0')}`;
const row = (over = {}) => {
  const base = [cn(1), 'Alex', 'Fakename', 'Computing', 'N5', 'A Teacher', 'No', 'Poor attendance', new Date(Date.UTC(2026, 8, 1)), 'Home Contacted', 'note', 'None', null];
  for (const [i, v] of Object.entries(over)) base[i] = v;
  return base;
};

describe('columnLetter / columnIndex', () => {
  it('converts both ways', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnLetter)).toEqual(['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']);
    for (const i of [0, 12, 25, 26, 300, 702]) expect(columnIndex(columnLetter(i))).toBe(i);
    expect(columnIndex('a')).toBe(null);
    expect(columnIndex('A1')).toBe(null);
    expect(columnIndex(3)).toBe(null);
  });
});

describe('suggestHeaderRow: tricky cases', () => {
  it('finds the header after a title and blank rows', () => {
    expect(suggestHeaderRow([['Title'], [], HEADERS, row()])).toEqual({ index: 2, count: 13, confident: true });
  });

  it('copes with case, spacing and hint changes in the headings', () => {
    const messy = HEADERS.map((x) => `  ${x.toUpperCase()}  `);
    messy[8] = 'Date (double-click to enter)';
    expect(suggestHeaderRow([['T'], messy])).toMatchObject({ index: 1, confident: true, count: 13 });
  });

  it('copes with the table starting in a later column', () => {
    const shifted = [null, null, ...HEADERS];
    const s = suggestHeaderRow([['T'], [], [], shifted]);
    expect(s).toMatchObject({ index: 3, confident: true });
    expect(autoMapColumns(shifted).mapping.candidateNumber).toBe(2);
  });

  it('ignores a title or instruction row that mentions a column name', () => {
    const grid = [['Candidate Number'], ['Enter the Candidate Number, Known As and Surname below'], [], HEADERS];
    expect(suggestHeaderRow(grid).index).toBe(3);
  });

  it('skips a lookup-style row with some matching names', () => {
    const grid = [['Level', 'Attainment Concern', 'Teacher Action', 'PT Action'], [], HEADERS];
    expect(suggestHeaderRow(grid).index).toBe(2);
  });

  it('finds a header row lower than the first preview page', () => {
    const grid = [...Array.from({ length: 19 }, () => ['intro text']), HEADERS];
    expect(suggestHeaderRow(grid)).toMatchObject({ index: 19, confident: true });
  });

  it('accepts a header with a few columns renamed', () => {
    const h = [...HEADERS];
    h[5] = 'Class Teacher';
    h[10] = 'Teacher notes';
    expect(suggestHeaderRow([h])).toMatchObject({ index: 0, confident: true, count: 11 });
  });

  it('gives a weak hint for a sheet that is not an attainment log', () => {
    expect(suggestHeaderRow([['Candidate Number', 'Known As', 'Surname', 'Reg Class']])).toEqual({ index: 0, count: 3, confident: false });
    expect(suggestHeaderRow([['nothing'], ['here']])).toEqual({ index: -1, count: 0, confident: false });
    expect(suggestHeaderRow([])).toEqual({ index: -1, count: 0, confident: false });
  });

  it('prefers the first full header row when there are two', () => {
    expect(suggestHeaderRow([HEADERS, row(), HEADERS]).index).toBe(0);
  });
});

describe('autoMapColumns and header configs', () => {
  it('maps every expected column and reports duplicates', () => {
    const h = [...HEADERS, 'Subject'];
    const { mapping, duplicates } = autoMapColumns(h);
    expect(mapping.candidateNumber).toBe(0);
    expect(mapping.ptNotes).toBe(12);
    expect(mapping.subject).toBe(3); // first wins
    expect(duplicates).toEqual([{ key: 'subject', indexes: [3, 13] }]);
  });

  it('marks missing columns as null', () => {
    const { mapping } = autoMapColumns(HEADERS.slice(0, 5));
    expect(mapping.level).toBe(4);
    expect(mapping.ptAction).toBe(null);
  });

  it('lists the header cells as mapping choices, including blank headings', () => {
    expect(headerChoices(['A', null, ' C '], 4)).toEqual([
      { index: 0, letter: 'A', text: 'A' }, { index: 1, letter: 'B', text: '' },
      { index: 2, letter: 'C', text: 'C' }, { index: 3, letter: 'D', text: '' },
    ]);
  });

  it('changing the header row or a mapping needs confirming again', () => {
    const data = [['T'], HEADERS, row()];
    const c = { ...initialHeaderConfig(data), confirmed: true };
    expect(c).toMatchObject({ headerIndex: 1, suggested: { confident: true } });
    expect(withMapping(c, 'level', null)).toMatchObject({ confirmed: false, mapping: { level: null } });
    const moved = withHeaderRow(c, data, 0);
    expect(moved).toMatchObject({ headerIndex: 0, confirmed: false });
    expect(moved.mapping.candidateNumber).toBe(null);
  });

  it('starts with no header row when none is found', () => {
    expect(initialHeaderConfig([['x']])).toMatchObject({ headerIndex: null, confirmed: false });
  });
});

describe('cell values', () => {
  it('normalises candidate numbers', () => {
    expect(normaliseCandidateNumber(cn(5))).toEqual({ value: cn(5), issue: null });
    expect(normaliseCandidateNumber(` ${cn(5).slice(0, 3)} ${cn(5).slice(3)} `)).toEqual({ value: cn(5), issue: null });
    expect(normaliseCandidateNumber(Number(cn(5)))).toEqual({ value: cn(5), issue: 'number' });
    expect(normaliseCandidateNumber(12345678)).toEqual({ value: `0${12345678}`, issue: 'padded' });
    expect(normaliseCandidateNumber(null).issue).toBe('missing');
    expect(normaliseCandidateNumber('  ').issue).toBe('missing');
    expect(normaliseCandidateNumber('12345').issue).toBe('invalid');
    expect(normaliseCandidateNumber('ABC123456').issue).toBe('invalid');
    expect(normaliseCandidateNumber(1.5).issue).toBe('invalid');
    expect(normaliseCandidateNumber(12345).issue).toBe('invalid');
  });

  it('reads real, text and serial dates (UK day/month order)', () => {
    const d = new Date(Date.UTC(2026, 7, 22));
    expect(parseDateCell(d)).toEqual({ date: d, kind: 'date' });
    expect(parseDateCell('22/08/2026')).toEqual({ date: d, kind: 'text' });
    expect(parseDateCell('22.8.26')).toEqual({ date: d, kind: 'text' });
    expect(parseDateCell('2026-08-22')).toEqual({ date: d, kind: 'text' });
    expect(parseDateCell(46256)).toEqual({ date: d, kind: 'serial' });
    expect(parseDateCell('31/02/2026')).toBe(null);
    expect(parseDateCell('08/22/2026')).toBe(null); // US order is not accepted
    expect(parseDateCell('next Tuesday')).toBe(null);
    expect(parseDateCell(null)).toBe(null);
    expect(parseDateCell(new Date('nope'))).toBe(null);
  });

  it('matches categories ignoring case and spacing', () => {
    expect(canonicalCategory('level', ' advanced  higher ')).toBe('Advanced Higher');
    expect(canonicalCategory('ptAction', 'NONE')).toBe('None');
    expect(canonicalCategory('level', 'S5')).toBe(null);
  });

  it('knows the same category lists as the fake-data generator', () => {
    expect(CATEGORIES.level).toEqual(LEVELS);
    expect(CATEGORIES.concern).toEqual(CONCERNS);
    expect(CATEGORIES.teacherAction).toEqual(TEACHER_ACTIONS);
    expect(CATEGORIES.ptAction).toEqual(PT_ACTIONS);
  });
});

describe('validateSheet', () => {
  const map = autoMapColumns(HEADERS).mapping;

  it('reports a clean sheet as ok', () => {
    const r = validateSheet([['T'], HEADERS, row(), row({ 0: cn(2) })], 1, map);
    expect(r).toMatchObject({ rowsRead: 2, blankRowsSkipped: 0, missingColumns: [], unknownValues: [] });
    expect(reportLevel(r)).toBe('ok');
  });

  it('finds every kind of problem, with Excel row numbers', () => {
    const data = [
      ['T'], HEADERS,                                  // rows 1-2
      row({ 0: Number(cn(3)) }),                        // 3: stored as number (fine)
      row({ 0: 12345678 }),                             // 4: lost leading zero
      [],                                               // 5: blank
      row({ 0: null }),                                 // 6: missing number (entries, so listed, not counted)
      row({ 0: '1234' }),                               // 7: invalid number (listed, not counted)
      row({ 8: '03/09/2026' }),                         // 8: text date (understood)
      row({ 8: null }),                                 // 9: missing date
      row({ 8: 'Sept' }),                               // 10: bad date
      row({ 4: 'S5', 11: null }),                       // 11: unknown level; blank PT action is fine
      row({ 4: 'S5', 7: 'Lateness' }),                  // 12
      [null, ' '],                                      // 13: blank
      [null, '#N/A', '#N/A', null, null, 'A Teacher'],  // 14: template row (lookups, a pre-filled teacher)
      [],                                               // 15: trailing blank (not counted)
    ];
    const r = validateSheet(data, 1, map);
    expect(r.rowsRead).toBe(7);
    expect(r.blankRowsSkipped).toBe(2);
    expect(r.templateRowsSkipped).toBe(1);
    expect(r.candidate).toEqual({ storedAsNumber: 1, leadingZeroRestored: [4], missing: [6], invalid: [7] });
    expect(r.dates).toEqual({ real: 6, text: 1, serial: 0, missing: [9], invalid: [10] });
    expect(r.unknownValues).toEqual([
      { key: 'level', label: 'Level', value: 'S5', count: 2 },
      { key: 'concern', label: 'Attainment Concern', value: 'Lateness', count: 1 },
    ]);
    expect(reportLevel(r)).toBe('warning');
  });

  it('is an error without a Candidate Number column or without rows', () => {
    expect(reportLevel(validateSheet([HEADERS, row()], 0, { ...map, candidateNumber: null }))).toBe('error');
    expect(reportLevel(validateSheet([HEADERS], 0, map))).toBe('error');
    expect(validateSheet([HEADERS, row()], 0, { ...map, ptNotes: null }).missingColumns).toEqual(['ptNotes']);
  });

  it('never puts candidate numbers or names in the report', () => {
    const r = validateSheet([HEADERS, row({ 0: '1234' }), row({ 0: 12345678 })], 0, map);
    const text = JSON.stringify(r);
    expect(text).not.toMatch(/\d{4,}/);
    expect(text).not.toContain('Fakename');
  });
});

describe('generated workbooks with different header rows', () => {
  it('suggests every sheet\'s header row and validates the edge cases', async () => {
    const ds = generateDataset({ seed: 33, departments: 6, rowsPerSheet: 50, headerRows: [2, 7, 4, 12, 3, 20] });
    const file = join(dir, 'headers_FAKE.xlsx');
    await writeWorkbook(ds, file);
    const sheets = await readExcelFile(file);
    const byName = Object.fromEntries(sheets.map((s) => [s.sheet, s.data]));

    for (const exp of ds.answerKey.departmentSheets) {
      const c = initialHeaderConfig(byName[exp.name]);
      expect(c.headerIndex + 1).toBe(exp.headerRow);
      expect(c.suggested.confident).toBe(true);
      const r = validateSheet(byName[exp.name], c.headerIndex, c.mapping);
      expect(r.rowsRead).toBe(exp.rowCount);
      expect(r.missingColumns).toEqual([]);
      expect(r.unknownValues).toEqual([]); // padded " N5  " is trimmed by the reader
      expect(r.candidate.invalid).toEqual([]);
    }
    const e = ds.edgeCases;
    const rep = (name) => { const c = initialHeaderConfig(byName[name]); return validateSheet(byName[name], c.headerIndex, c.mapping); };
    expect(rep(e.numericCandidateNumber.sheet).candidate.storedAsNumber).toBe(1);
    expect(rep(e.blankRowsInData.sheet).blankRowsSkipped).toBe(e.blankRowsInData.count);
    expect(rep(e.textDate.sheet).dates.text).toBe(1);

    for (const name of ds.answerKey.otherSheets) expect(initialHeaderConfig(byName[name]).suggested.confident).toBe(name === 'Template');
  });
});

describe('settings profiles', () => {
  const sheets = [
    { name: 'Instructions', included: false },
    { name: 'Technologies', included: true },
    { name: 'Languages', included: true },
  ];
  const data = {
    Instructions: [['How to']],
    Technologies: [['T'], [], HEADERS, row()],
    Languages: [['T'], HEADERS, row()],
  };
  const configs = {
    Technologies: { ...initialHeaderConfig(data.Technologies), confirmed: true },
    Languages: { ...withMapping(initialHeaderConfig(data.Languages), 'ptNotes', null), confirmed: true },
  };

  it('holds only sheet names, flags, row numbers and column letters', () => {
    const p = buildProfile(sheets, configs);
    expect(p.kind).toBe(PROFILE_KIND);
    expect(p.sheets[0]).toEqual({ name: 'Instructions', included: false, headerRow: null, columns: null });
    expect(p.sheets[1]).toMatchObject({ name: 'Technologies', included: true, headerRow: 3 });
    expect(p.sheets[1].columns).toMatchObject({ candidateNumber: 'A', date: 'I', ptNotes: 'M' });
    expect(p.sheets[2].columns.ptNotes).toBe(null);
    const text = profileToText(p);
    expect(text).not.toContain('Candidate Number'); // not even header text
    expect(text).not.toContain('Fakename');
    expect(text).not.toMatch(/\d{5,}/);
  });

  it('round-trips through text and re-applies to the workbook', () => {
    const p = parseProfile(profileToText(buildProfile(sheets, configs)));
    const fresh = sheets.map((s) => ({ ...s, included: s.name !== 'Languages' })); // user's defaults differ
    const out = applyProfile(fresh, data, p);
    expect(out.sheets.map((s) => s.included)).toEqual([false, true, true]);
    expect(out.configs.Technologies).toMatchObject({ headerIndex: 2, confirmed: true, fromProfile: true });
    expect(out.configs.Languages.mapping.ptNotes).toBe(null);
    expect(out.configs.Languages.mapping.ptAction).toBe(11);
    expect(out.notes).toEqual([]);
  });

  it('does not confirm a saved header row that no longer fits, and notes new or missing sheets', () => {
    const p = buildProfile(sheets, configs);
    const moved = { ...data, Technologies: [['T'], HEADERS, row()] }; // header moved up a row
    const now = [...sheets.filter((s) => s.name !== 'Languages'), { name: 'Sciences', included: true }];
    const out = applyProfile(now, moved, p);
    expect(out.configs.Technologies.confirmed).toBe(false);
    expect(out.notes).toEqual([
      '"Technologies": the saved header row (row 3) no longer matches. Please check it.',
      '"Sciences" is not in the profile, so it was left as found (included).',
      '"Languages" is in the profile but not in this workbook.',
    ]);
  });

  it('rejects anything that is not a clean settings profile', () => {
    const good = buildProfile(sheets, configs);
    const bad = (mut) => { const p = structuredClone(good); mut(p); return () => validateProfile(p); };
    expect(bad((p) => { p.pupils = []; })).toThrow(ProfileError);
    expect(bad((p) => { p.kind = 'other'; })).toThrow(/not an Attainment Tracker/);
    expect(bad((p) => { p.version = 2; })).toThrow(/version/);
    expect(bad((p) => { p.sheets[1].values = ['x']; })).toThrow(/Unexpected item "values"/);
    expect(bad((p) => { p.sheets[1].columns.candidateNumber = 'Candidate Number'; })).toThrow(/letters/);
    expect(bad((p) => { p.sheets[1].columns.pupilName = 'B'; })).toThrow(/unknown column/);
    expect(bad((p) => { p.sheets[1].headerRow = '3'; })).toThrow(/row number/);
    expect(bad((p) => { p.sheets[1].name = cn(7); })).toThrow(/candidate number/);
    expect(bad((p) => { p.sheets[1].name = 'x'.repeat(40); })).toThrow(/not valid/);
    expect(bad((p) => { p.sheets.push({ ...p.sheets[1] }); })).toThrow(/twice/);
    expect(() => parseProfile('not json')).toThrow(/could not be read/);
    expect(() => parseProfile(' '.repeat(70000))).toThrow(/too large/);
    expect(() => parseProfile('[]')).toThrow(/not a settings profile/);
  });

  it('works with a real generated workbook end to end', async () => {
    const ds = generateDataset({ seed: 2, departments: 3, rowsPerSheet: 15 });
    const file = join(dir, 'profile_FAKE.xlsx');
    await writeWorkbook(ds, file);
    const raw = await readExcelFile(readFileSync(file));
    const d = Object.fromEntries(raw.map((s) => [s.sheet, s.data]));
    const list = listSheets(raw.map((s) => ({ name: s.sheet, data: s.data })));
    const cfg = {};
    for (const s of list.filter((x) => x.included)) cfg[s.name] = { ...initialHeaderConfig(d[s.name]), confirmed: true };
    const p = parseProfile(profileToText(buildProfile(list, cfg)));
    const out = applyProfile(listSheets(raw.map((s) => ({ name: s.sheet, data: s.data }))), d, p);
    for (const exp of ds.answerKey.departmentSheets) expect(out.configs[exp.name]).toMatchObject({ headerIndex: exp.headerRow - 1, confirmed: true });
    expect(out.notes).toEqual([]);
  });
});
