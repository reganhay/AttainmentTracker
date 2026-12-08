import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import readExcelFile from 'read-excel-file/node';
import { generateDataset, writeWorkbook, HEADERS } from '../../tools/make_fake_workbook.mjs';
import { loadWorkbook } from '../../src/ingest/loadWorkbook.js';
import { includedSheets, listSheets } from '../../src/ingest/sheets.js';
import { autoMapColumns, initialHeaderConfig } from '../../src/ingest/headers.js';
import { formatDate } from '../../src/ingest/values.js';
import { AWAITING_PT, cleanText, combineSheets, levelRank, normaliseRow } from '../../src/model/concerns.js';
import { buildPupilIndex } from '../../src/model/pupils.js';
import { inferSession, qualityFlags, sessionFor, sessionStartYear } from '../../src/model/quality.js';
import { buildModel, modelSummary, rowLabel } from '../../src/model/index.js';

let dir;
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'attainment-model-')); });
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

const nodeReader = (bytes) => readExcelFile(Buffer.from(bytes));

/** Load a workbook and confirm the suggested header row on every department sheet. */
async function modelFromFile(path, opts) {
  const wb = await loadWorkbook(new Uint8Array(readFileSync(path)), 'book_FAKE.xlsx', nodeReader);
  const sheets = includedSheets(listSheets(wb.sheets)).map((s) => {
    const data = wb.sheets.find((x) => x.name === s.name).data;
    const { headerIndex, mapping } = initialHeaderConfig(data);
    return { name: s.name, data, headerIndex, mapping };
  });
  return buildModel(sheets, opts);
}

// Fake candidate numbers built at runtime so no 9-digit literal sits in the source.
const cn = (n) => `1${String(n).padStart(8, '0')}`;
const MAPPING = autoMapColumns(HEADERS).mapping;
const d = (y, m, day) => new Date(Date.UTC(y, m - 1, day));
const raw = (over = {}) => {
  const base = [cn(1), 'Alex', 'Fakename', 'Computing', 'N5', 'A Teacher', 'No', 'Poor attendance', d(2026, 9, 1), 'Home Contacted', 'note', 'None', null];
  for (const [i, v] of Object.entries(over)) base[i] = v;
  return base;
};
const sheet = (name, rows, headerIndex = 2) => ({ name, data: [['Title'], [], HEADERS, ...rows], headerIndex, mapping: MAPPING });

describe('normaliseRow', () => {
  it('cleans every column and adds Department and a stable id', () => {
    const r = normaliseRow(raw({ 0: Number(cn(2)), 3: ' Computing ', 4: ' higher ', 6: 'yes', 7: 'poor  BEHAVIOUR', 11: null, 12: '  ' }), MAPPING, { department: 'Technologies', excelRow: 9 });
    expect(r).toMatchObject({
      id: 'Technologies!9', department: 'Technologies', excelRow: 9,
      candidateNumber: cn(2), candidateIssue: null, subject: 'Computing',
      level: 'Higher', levelRank: 3, previousConcern: 'Yes', concern: 'Poor behaviour',
      ptAction: null, awaitingPt: true, ptActionLabel: AWAITING_PT, ptNotes: null,
    });
    expect(r.date).toEqual(d(2026, 9, 1));
    expect(r.dateIssue).toBe(null);
  });

  it('restores lost leading zeros and keeps candidate numbers as text', () => {
    const r = normaliseRow(raw({ 0: 12345678 }), MAPPING, { department: 'X', excelRow: 4 });
    expect(r.candidateNumber).toBe(`0${12345678}`);
    expect(r.candidateIssue).toBe('padded');
  });

  it('reads text and serial dates, and marks unreadable or missing ones', () => {
    const at = (v) => normaliseRow(raw({ 8: v }), MAPPING, { department: 'X', excelRow: 4 });
    expect(formatDate(at('03/10/2026').date)).toBe('03/10/2026');
    expect(formatDate(at(46300).date)).toBe('05/10/2026');
    expect(at('10/31/2026')).toMatchObject({ date: null, dateIssue: 'invalid' });
    expect(at(null)).toMatchObject({ date: null, dateIssue: 'missing' });
  });

  it('keeps unknown category values as typed (trimmed) rather than dropping them', () => {
    const r = normaliseRow(raw({ 4: ' S3  Broad ', 7: 'Homework not done' }), MAPPING, { department: 'X', excelRow: 4 });
    expect(r.level).toBe('S3 Broad');
    expect(r.levelRank).toBe(null);
    expect(r.concern).toBe('Homework not done');
  });

  it('keeps line breaks inside notes but trims the ends', () => {
    const r = normaliseRow(raw({ 10: '  line one\nline two  ' }), MAPPING, { department: 'X', excelRow: 4 });
    expect(r.teacherNotes).toBe('line one\nline two');
  });

  it('copes with a column that is not mapped', () => {
    const r = normaliseRow(raw(), { ...MAPPING, ptAction: null, teacher: null }, { department: 'X', excelRow: 4 });
    expect(r.teacher).toBe(null);
    expect(r.awaitingPt).toBe(true);
  });

  it('orders levels', () => {
    expect(['N3', 'N4', 'N5', 'Higher', 'Advanced Higher'].map(levelRank)).toEqual([0, 1, 2, 3, 4]);
    expect(cleanText(d(2026, 9, 1))).toBe('2026-09-01');
  });
});

describe('combineSheets and the pupil index', () => {
  const sheets = [
    sheet('Technologies', [
      raw(),
      [],
      raw({ 3: 'CDT', 7: 'Poor test results', 8: d(2026, 11, 5), 11: null }),
      raw({ 0: cn(2), 1: 'Bailey', 8: d(2026, 10, 1) }),
    ]),
    sheet('Languages', [
      raw({ 3: 'French', 8: d(2026, 8, 20), 1: 'ALEX', 2: 'FAKENAME' }),
      raw({ 0: null, 1: 'Nobody' }),
    ], 2),
  ];
  const concerns = combineSheets(sheets);
  const pupils = buildPupilIndex(concerns);

  it('combines the sheets in order, skipping blank rows, with Excel row numbers', () => {
    // Languages row 5 has entries but no candidate number: it is listed by buildModel, not counted.
    expect(concerns.map((c) => c.id)).toEqual(['Technologies!4', 'Technologies!6', 'Technologies!7', 'Languages!4']);
    expect(new Set(concerns.map((c) => c.id)).size).toBe(concerns.length);
  });

  it('links a pupil across departments', () => {
    const p = pupils.get(cn(1));
    expect(p).toMatchObject({
      knownAs: 'Alex', surname: 'Fakename', departments: ['Languages', 'Technologies'],
      subjects: ['CDT', 'Computing', 'French'], concernCount: 3, awaitingPt: 1,
      concernsByDepartment: { Technologies: 2, Languages: 1 },
      concernTypes: { 'Poor attendance': 2, 'Poor test results': 1 },
      rowIds: ['Technologies!4', 'Technologies!6', 'Languages!4'],
    });
    expect(p.firstDate).toEqual(d(2026, 8, 20));
    expect(p.lastDate).toEqual(d(2026, 11, 5));
    // Same name in different capitals counts as one name.
    expect(p.names).toHaveLength(1);
  });

  it('leaves rows without a candidate number out of the index', () => {
    expect([...pupils.keys()]).toEqual([cn(1), cn(2)]);
  });

  it('shows the most common name and lists every spelling', () => {
    const rows = combineSheets([sheet('A', [raw({ 1: 'Alexie' }), raw(), raw()])]);
    const p = buildPupilIndex(rows).get(cn(1));
    expect(p.knownAs).toBe('Alex');
    expect(p.names).toEqual([{ knownAs: 'Alex', surname: 'Fakename', count: 2 }, { knownAs: 'Alexie', surname: 'Fakename', count: 1 }]);
  });
});

describe('data-quality flags', () => {
  it('works out the school session from the dates', () => {
    expect(sessionStartYear(d(2026, 8, 1))).toBe(2026);
    expect(sessionStartYear(d(2027, 7, 31))).toBe(2026);
    const s = inferSession([{ date: d(2026, 9, 1) }, { date: d(2026, 10, 1) }, { date: d(2025, 9, 1) }, { date: null }]);
    expect(s.label).toBe('2026–27');
    expect(inferSession([])).toBe(null);
  });

  it('flags name mismatches, duplicates, dates outside the session, future dates and unlinked rows', () => {
    const model = buildModel([sheet('A', [
      raw(),
      raw({ 1: 'Alexie' }),
      raw(), // exact copy of the first row
      raw({ 0: cn(3), 8: d(2025, 6, 30) }), // previous session
      raw({ 0: cn(4), 8: d(2026, 12, 20) }),
      raw({ 0: 'abc' }), // entries but no valid candidate number: listed, not counted
      raw({ 0: cn(5), 8: 'soon' }),
      [null, '#N/A', '#N/A', null, null, null, null, null, null, null, null, null, null], // only #N/A lookups: counts as blank
      [null, '#N/A', '#N/A', 'Computing', 'N5', 'A Teacher'], // template with pre-filled class details
    ])], { today: d(2026, 12, 8) });
    const q = model.quality;
    expect(model.concerns).toHaveLength(6);
    expect(q.templateRows).toBe(1);
    expect(rowLabel(model, 'A!9')).toBe('A row 9');
    expect(q.session.label).toBe('2026–27');
    expect(q.nameMismatches).toEqual([{ candidateNumber: cn(1), variants: 2, rowIds: ['A!4', 'A!5', 'A!6'] }]);
    expect(q.duplicates).toEqual([{ id: 'A!6', duplicateOf: 'A!4' }]);
    expect(q.outsideSession).toEqual(['A!7']);
    expect(q.future).toEqual(['A!8']);
    expect(q.unlinked).toEqual(['A!9']);
    expect(q.missingDates).toEqual(['A!10']);
  });

  it('does not call rows in different sheets duplicates', () => {
    const rows = combineSheets([sheet('A', [raw()]), sheet('B', [raw()])]);
    expect(qualityFlags(rows, buildPupilIndex(rows)).duplicates).toEqual([]);
  });

  it('accepts the last day of the session and a given session', () => {
    const rows = combineSheets([sheet('A', [raw({ 8: d(2027, 7, 31) }), raw({ 8: d(2027, 8, 1) })])]);
    const q = qualityFlags(rows, buildPupilIndex(rows), { session: sessionFor(2026) });
    expect(q.outsideSession).toEqual(['A!5']);
  });
});

describe('joins and counts match the generator\'s answer key', () => {
  for (const opts of [
    { seed: 3, departments: 3, rowsPerSheet: 60, pupils: 40 },
    { seed: 21, departments: 5, rowsPerSheet: 80, pupils: 90, headerRows: [2, 9, 4, 15, 6] },
    { seed: 8, departments: 1, rowsPerSheet: 50, pupils: 30 },
  ]) {
    it(`seed ${opts.seed}: ${opts.departments} department(s)`, async () => {
      const ds = generateDataset(opts);
      const path = join(dir, `model_${opts.seed}_FAKE.xlsx`);
      await writeWorkbook(ds, path);
      const model = await modelFromFile(path);
      const key = ds.answerKey;

      expect(model.departments).toEqual(key.departmentSheets.map((s) => s.name));
      expect(modelSummary(model)).toMatchObject({
        concerns: key.concernCount,
        departments: key.departmentSheets.length,
        pupils: key.pupilCount,
        multiDepartmentPupils: key.multiDepartmentPupils,
        awaitingPt: key.awaitingPt,
      });
      expect(model.quality.session.label).toBe(key.session);
      for (const s of key.departmentSheets) {
        expect(model.concerns.filter((c) => c.department === s.name)).toHaveLength(s.rowCount);
      }

      // Every pupil: same concerns, departments, subjects and dates as generated.
      const expected = new Map();
      for (const c of ds.concerns) {
        const e = expected.get(c.candidateNumber) ?? { count: 0, depts: new Set(), subjects: new Set(), dates: [] };
        e.count++; e.depts.add(c.department); e.subjects.add(c.subject); e.dates.push(c.date.getTime());
        expected.set(c.candidateNumber, e);
      }
      expect(model.pupils.size).toBe(expected.size);
      for (const [num, e] of expected) {
        const p = model.pupils.get(num);
        expect(p, 'pupil found').toBeTruthy();
        expect(p.concernCount).toBe(e.count);
        expect(p.departments).toEqual([...e.depts].sort((a, b) => a.localeCompare(b, 'en-GB')));
        expect(p.subjects).toEqual([...e.subjects].sort((a, b) => a.localeCompare(b, 'en-GB')));
        expect(p.firstDate.getTime()).toBe(Math.min(...e.dates));
        expect(p.lastDate.getTime()).toBe(Math.max(...e.dates));
      }

      // Edge cases.
      const edge = ds.edgeCases;
      expect(model.pupils.has(edge.leadingZeroCandidateNumber)).toBe(true);
      expect(model.pupils.has(edge.numericCandidateNumber.candidateNumber)).toBe(true);
      expect(model.concerns.every((c) => /^\d{9}$/.test(c.candidateNumber))).toBe(true);
      expect(model.concerns.every((c) => c.date && !c.dateIssue)).toBe(true);
      expect(model.concerns.every((c) => c.levelRank != null)).toBe(true); // padded " N5  " was cleaned
      expect(model.quality.duplicates).toHaveLength(1);
      expect(model.byId.get(model.quality.duplicates[0].id).department).toBe(edge.duplicateRow.sheet);
      const mismatchPupil = model.pupils.get(edge.nameMismatch.candidateNumber);
      const expectMismatch = mismatchPupil.concernCount > 1;
      expect(model.quality.nameMismatches.map((m) => m.candidateNumber).includes(edge.nameMismatch.candidateNumber)).toBe(expectMismatch);
      expect(model.quality.nameMismatches).toHaveLength(expectMismatch ? 1 : 0);
      expect(model.quality.outsideSession).toEqual([]);
      expect(model.quality.unlinked).toEqual([]);

      // Ids are stable: building again gives the same ids.
      const again = await modelFromFile(path);
      expect(again.concerns.map((c) => c.id)).toEqual(model.concerns.map((c) => c.id));
      expect(new Set(model.concerns.map((c) => c.id)).size).toBe(model.concerns.length);
    });
  }

  it('the supplied fake fixture: 300 concerns, 72 pupils, 58 in more than one department', async () => {
    const model = await modelFromFile(resolve('tests/fixtures/attainment_log_FAKE.xlsx'));
    expect(modelSummary(model)).toEqual({
      concerns: 300, departments: 3, pupils: 72, multiDepartmentPupils: 58, threePlusDepartmentPupils: 27, awaitingPt: 44,
    });
    expect(Math.max(...[...model.pupils.values()].map((p) => p.concernCount))).toBe(10);
    expect(rowLabel(model, model.concerns[0].id)).toBe(`${model.concerns[0].department} row ${model.concerns[0].excelRow}`);
  });
});
