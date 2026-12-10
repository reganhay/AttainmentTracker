import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readExcelFile from 'read-excel-file/node';
import { zipSync, strToU8 } from 'fflate';
import { generateDataset, writeWorkbook, HEADERS } from '../../tools/make_fake_workbook.mjs';
import { isDepartmentHeaderRow, matchColumn, matchHeaderRow, normaliseHeader } from '../../src/ingest/columns.js';
import {
  findHeaderRow, includedSheets, listSheets, selectAllDepartments, selectOnly, setIncluded, sheetTitle, summariseSheet,
} from '../../src/ingest/sheets.js';
import { parseSheetStates, readSheetStates } from '../../src/ingest/workbookInfo.js';
import { checkFileName, loadWorkbook, WorkbookLoadError } from '../../src/ingest/loadWorkbook.js';

let dir;
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'attainment-ingest-')); });
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

const nodeReader = (bytes) => readExcelFile(Buffer.from(bytes));
const load = (path) => loadWorkbook(new Uint8Array(readFileSync(path)), path.split('/').pop(), nodeReader);

describe('column matching', () => {
  it('ignores case, spacing, punctuation and "(...)" hints', () => {
    expect(normaliseHeader('  Date (Double click cell) ')).toBe('date');
    expect(matchColumn('Date (Double click cell)')).toBe('date');
    expect(matchColumn('candidate  number')).toBe('candidateNumber');
    expect(matchColumn('SUBJECT TEACHER')).toBe('teacher');
    expect(matchColumn('P.T. Action')).toBe(null); // not the same words
    expect(matchColumn('PT-Action')).toBe('ptAction');
    expect(matchColumn(null)).toBe(null);
    expect(matchColumn(123)).toBe(null);
  });

  it('recognises the real header row but not lookup lists or class lists', () => {
    expect(isDepartmentHeaderRow(HEADERS)).toBe(true);
    expect(matchHeaderRow(HEADERS).count).toBe(13);
    expect(isDepartmentHeaderRow(['Candidate Number', 'Known As', 'Surname', 'Reg Class'])).toBe(false);
    expect(isDepartmentHeaderRow(['Level', 'Attainment Concern', 'Teacher Action', 'PT Action'])).toBe(false);
    // All columns except Candidate Number: not enough to join on, so not a department sheet.
    expect(isDepartmentHeaderRow(HEADERS.slice(1))).toBe(false);
  });

  it('accepts a header row with a few columns renamed or missing', () => {
    const row = [...HEADERS];
    row[5] = 'Teacher';
    row[10] = 'Notes';
    row.splice(12, 1);
    expect(isDepartmentHeaderRow(row)).toBe(true);
  });
});

describe('sheet summaries', () => {
  const grid = [
    ['Technologies Attainment Log (FAKE DATA)'],
    [],
    [null, null],
    HEADERS,
    [`1${'0'.repeat(7)}1`, 'A', 'B'],
    [null, '  '],
    [`1${'0'.repeat(7)}2`, 'C', 'D'],
    [null, '#N/A', '#N/A'], // a template row: name lookups but no candidate number
  ];

  it('reads the title from the first non-blank cell of row 1', () => {
    expect(sheetTitle(grid)).toBe('Technologies Attainment Log (FAKE DATA)');
    expect(sheetTitle([[null, '  Title  ']])).toBe('Title');
    expect(sheetTitle([])).toBe('');
  });

  it('finds the header row and counts data rows, skipping blanks', () => {
    expect(findHeaderRow(grid)).toBe(3);
    expect(summariseSheet({ name: 'Technologies', data: grid })).toEqual({
      name: 'Technologies', hidden: false, title: 'Technologies Attainment Log (FAKE DATA)',
      isDepartment: true, department: 'Technologies', looksLikeLog: true,
      headerRow: 4, matchedColumns: 13, nonBlankRows: 4, dataRows: 2, // the template row is not counted
    });
  });

  it('only a department name makes a sheet a department, not its header row', () => {
    // A template or copy has the log header row, but is not named after a department.
    for (const name of ['Template', 'Copy of Science', 'Science (2)', 'English']) {
      expect(summariseSheet({ name, data: grid })).toMatchObject({ isDepartment: false, looksLikeLog: true, headerRow: 4 });
    }
    // A department sheet whose header row isn't found is still a department (the header step asks for the row).
    expect(summariseSheet({ name: 'Maths', data: [['Title']] })).toMatchObject({ isDepartment: true, looksLikeLog: false, headerRow: null });
    const list = listSheets([{ name: 'Template', data: grid }, { name: 'Sciences', data: grid }]);
    expect(list.map((s) => [s.name, s.included])).toEqual([['Template', false], ['Sciences', true]]);
    // ...but it can still be ticked by hand.
    expect(includedSheets(setIncluded(list, 'Template', true)).map((s) => s.name)).toEqual(['Template', 'Sciences']);
  });

  it('treats sheets without a header row as non-department', () => {
    const s = summariseSheet({ name: 'Instructions', data: [['How to'], [], ['Step 1']], hidden: true });
    expect(s).toMatchObject({ isDepartment: false, headerRow: null, dataRows: null, nonBlankRows: 2, hidden: true });
  });

  it('handles an empty sheet', () => {
    expect(summariseSheet({ name: 'Sheet1', data: [] })).toMatchObject({ isDepartment: false, nonBlankRows: 0, title: '' });
  });

  it('only searches the first 30 rows for the header', () => {
    const late = [...Array(35).fill([]), HEADERS];
    expect(findHeaderRow(late)).toBe(-1);
  });
});

describe('selection', () => {
  const list = listSheets([
    { name: 'Instructions', data: [['x']] },
    { name: 'Technologies', data: [HEADERS] },
    { name: 'Languages', data: [[], HEADERS] },
    { name: 'Lookups', data: [['Level']], hidden: true },
  ]);
  const names = (l) => includedSheets(l).map((s) => s.name);

  it('includes department sheets and excludes others by default', () => {
    expect(names(list)).toEqual(['Technologies', 'Languages']);
  });

  it('lets the user override in either direction', () => {
    let l = setIncluded(list, 'Technologies', false);
    l = setIncluded(l, 'Lookups', true);
    expect(names(l)).toEqual(['Languages', 'Lookups']);
    expect(names(list)).toEqual(['Technologies', 'Languages']); // original unchanged
  });

  it('has "only my department" and "select all departments" shortcuts', () => {
    const only = selectOnly(list, 'Languages');
    expect(names(only)).toEqual(['Languages']);
    expect(names(selectAllDepartments(setIncluded(only, 'Instructions', true)))).toEqual(['Technologies', 'Languages']);
  });
});

describe('hidden sheet detection', () => {
  it('parses sheet states from workbook.xml', () => {
    const xml = '<workbook><sheets>'
      + '<sheet name="A &amp; B" sheetId="1" r:id="rId1"/>'
      + '<sheet state="hidden" name="Lookups" sheetId="2" r:id="rId2"/>'
      + "<x:sheet name='Secret' state='veryHidden' sheetId='3'/>"
      + '</sheets></workbook>';
    expect(parseSheetStates(xml)).toEqual([
      { name: 'A & B', state: 'visible' },
      { name: 'Lookups', state: 'hidden' },
      { name: 'Secret', state: 'veryHidden' },
    ]);
  });

  it('returns an empty map for bytes that are not a workbook', () => {
    expect(readSheetStates(new Uint8Array([1, 2, 3])).size).toBe(0);
    expect(readSheetStates(zipSync({ 'other.txt': strToU8('hi') })).size).toBe(0);
  });
});

describe('loadWorkbook', () => {
  it('rejects non-xlsx files with a helpful message', () => {
    expect(() => checkFileName('log.xls')).toThrow(/Save As/);
    expect(() => checkFileName('log.csv')).toThrow(/CSV/);
    expect(() => checkFileName('notes.docx')).toThrow(WorkbookLoadError);
    expect(() => checkFileName('LOG.XLSX')).not.toThrow();
  });

  it('gives a friendly error for a corrupt or protected file', async () => {
    await expect(loadWorkbook(new Uint8Array([0x50, 0x4b, 1, 2, 3]), 'bad.xlsx', nodeReader)).rejects.toThrow(WorkbookLoadError);
    // Password-protected workbooks are saved as OLE2 compound files (same signature as .xls).
    const ole2 = new Uint8Array(4096);
    ole2.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(loadWorkbook(ole2, 'protected.xlsx', nodeReader)).rejects.toMatchObject({ code: 'PROTECTED_OR_XLS' });
    await expect(loadWorkbook(new Uint8Array(), 'empty.xlsx', nodeReader)).rejects.toMatchObject({ code: 'EMPTY' });
  });

  it('lists the committed fixture: three department sheets, header on row 3', async () => {
    const wb = await load('tests/fixtures/attainment_log_FAKE.xlsx');
    const list = listSheets(wb.sheets);
    expect(list.map((s) => [s.name, s.isDepartment, s.headerRow, s.hidden, s.included])).toEqual([
      ['Technologies', true, 3, false, true],
      ['Health & Wellbeing', true, 3, false, true],
      ['Languages', true, 3, false, true],
    ]);
    expect(list.reduce((n, s) => n + s.dataRows, 0)).toBe(300);
    expect(list[0].title).toMatch(/^Technologies Attainment Log/);
  });

  it('matches the generator answer key on a generated workbook', async () => {
    const ds = generateDataset({ seed: 21, departments: 5, rowsPerSheet: 40 });
    const file = join(dir, 'stage1_FAKE.xlsx');
    await writeWorkbook(ds, file);
    const list = listSheets((await load(file)).sheets);
    const key = ds.answerKey;

    expect(list.map((s) => s.name)).toEqual(key.sheetNames);
    expect(includedSheets(list).map((s) => s.name)).toEqual(key.departmentSheets.map((s) => s.name));
    for (const exp of key.departmentSheets) {
      const s = list.find((x) => x.name === exp.name);
      expect(s.headerRow).toBe(exp.headerRow);
      expect(s.dataRows).toBe(exp.rowCount);
    }
    for (const name of key.otherSheets) expect(list.find((x) => x.name === name)).toMatchObject({ isDepartment: false, included: false });
    // The blank template has the full header row, but is not ticked.
    expect(list.find((x) => x.name === 'Template')).toMatchObject({ looksLikeLog: true, isDepartment: false, included: false });
    expect(list.filter((s) => s.hidden).map((s) => s.name)).toEqual(key.hiddenSheets);
    expect(key.hiddenSheets).toEqual(['Lookups']);
  });

  it('works for a department-only file with a single sheet', async () => {
    const ds = generateDataset({ seed: 4, departments: 1, extraSheets: false, edgeCases: false, rowsPerSheet: 10 });
    const file = join(dir, 'single_FAKE.xlsx');
    await writeWorkbook(ds, file);
    const list = listSheets((await load(file)).sheets);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Technologies', isDepartment: true, included: true, dataRows: 10, hidden: false });
  });
});
