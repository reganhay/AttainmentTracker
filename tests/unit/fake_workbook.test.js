import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readExcelFile from 'read-excel-file/node';
import { generateDataset, writeWorkbook, HEADERS } from '../../tools/make_fake_workbook.mjs';
import { matchDepartment } from '../../src/ingest/departments.js';

let dir;
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'attainment-test-')); });
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

const isHeaderRow = (row) => row?.[0] === 'Candidate Number' && row.length >= HEADERS.length;

describe('generateDataset', () => {
  it('is deterministic for a given seed', () => {
    const a = generateDataset({ seed: 42 });
    const b = generateDataset({ seed: 42 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(generateDataset({ seed: 43 }))).not.toBe(JSON.stringify(a));
  });

  it('uses the requested header rows and department count', () => {
    const ds = generateDataset({ seed: 1, departments: 4, headerRows: [3, 5, 2, 8] });
    expect(ds.answerKey.departmentSheets.map((s) => s.headerRow)).toEqual([3, 5, 2, 8]);
    expect(ds.answerKey.departmentSheets).toHaveLength(4);
  });

  it('only produces 9-digit text candidate numbers and session dates', () => {
    const ds = generateDataset({ seed: 3, edgeCases: false });
    for (const c of ds.concerns) {
      expect(c.candidateNumber).toMatch(/^\d{9}$/);
      expect(c.date.getUTCFullYear()).toBe(2026);
    }
  });

  it('names the first seven sheets after the school\'s departments', () => {
    const ds = generateDataset({ seed: 1, departments: 10, rowsPerSheet: 5 });
    const named = ds.answerKey.departmentSheets.filter((s) => s.named).map((s) => s.name);
    expect(named.map(matchDepartment)).toEqual(['Technologies', 'Health & Wellbeing', 'Languages', 'Science', 'Maths', 'Expressive Arts', 'Humanities']);
    expect(ds.answerKey.departmentSheets.filter((s) => !s.named).map((s) => matchDepartment(s.name))).toEqual([null, null, null]);
    expect(ds.answerKey.otherSheets).toEqual(['Instructions', 'Lookups', 'Class List', 'Template']);
  });

  it('can omit extra sheets and edge cases', () => {
    const ds = generateDataset({ seed: 3, extraSheets: false, edgeCases: false });
    expect(ds.answerKey.otherSheets).toEqual([]);
    expect(ds.edgeCases).toEqual({});
  });
});

describe('writeWorkbook round trip', () => {
  it('writes a workbook whose structure matches the answer key', async () => {
    const ds = generateDataset({ seed: 11, departments: 3, rowsPerSheet: 60 });
    const file = join(dir, 'roundtrip_FAKE.xlsx');
    await writeWorkbook(ds, file);
    const sheets = await readExcelFile(file);

    expect(sheets.map((s) => s.sheet)).toEqual(ds.answerKey.sheetNames);

    for (const expected of ds.answerKey.departmentSheets) {
      const { data } = sheets.find((s) => s.sheet === expected.name);
      expect(data[0][0]).toContain('(FAKE DATA)');
      const headerIndex = data.findIndex(isHeaderRow);
      expect(headerIndex + 1).toBe(expected.headerRow);
      expect(data[headerIndex]).toEqual(HEADERS);
      const body = data.slice(headerIndex + 1).filter((r) => r.some((v) => v != null));
      expect(body).toHaveLength(expected.rowCount);
    }

    // Non-department sheets never contain the full header row, except the blank template.
    for (const name of ds.answerKey.otherSheets) {
      const { data } = sheets.find((s) => s.sheet === name);
      expect(data.some(isHeaderRow)).toBe(name === 'Template');
    }
  });

  it('includes the documented edge cases', async () => {
    const ds = generateDataset({ seed: 5 });
    const file = join(dir, 'edge_FAKE.xlsx');
    await writeWorkbook(ds, file);
    const sheets = await readExcelFile(file);
    const byName = Object.fromEntries(sheets.map((s) => [s.sheet, s.data]));
    const e = ds.edgeCases;

    const all = Object.values(byName).flat();
    expect(all.some((r) => r[0] === e.leadingZeroCandidateNumber)).toBe(true);
    expect(byName[e.numericCandidateNumber.sheet].some((r) => typeof r[0] === 'number')).toBe(true);
    expect(byName[e.textDate.sheet].some((r) => r[8] === e.textDate.value)).toBe(true);

    const s0 = byName[e.blankRowsInData.sheet];
    const h = s0.findIndex(isHeaderRow);
    const lastData = s0.length - 1;
    const blanksInside = s0.slice(h + 1, lastData).filter((r) => r.every((v) => v == null));
    expect(blanksInside).toHaveLength(e.blankRowsInData.count);
  });
});

describe('committed fixture (tests/fixtures/attainment_log_FAKE.xlsx)', () => {
  it('has three department sheets with the header on row 3, all marked FAKE', async () => {
    const sheets = await readExcelFile('tests/fixtures/attainment_log_FAKE.xlsx');
    expect(sheets.map((s) => s.sheet)).toEqual(['Technologies', 'Health & Wellbeing', 'Languages']);
    let total = 0;
    for (const { data } of sheets) {
      expect(data[0][0]).toContain('FAKE DATA');
      expect(data.findIndex(isHeaderRow)).toBe(2);
      expect(data[2]).toEqual(HEADERS);
      total += data.length - 3;
    }
    expect(total).toBe(300);
  });
});
