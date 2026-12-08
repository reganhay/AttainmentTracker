/**
 * Sheet listing and department-sheet detection (PLAN.md, Stage 1).
 * Pure functions: they take sheet data already read into memory.
 */
import { HEADER_SEARCH_ROWS, isDepartmentHeaderRow, matchHeaderRow } from './columns.js';
import { isBlankCell, normaliseCandidateNumber } from './values.js';

const isBlank = isBlankCell;
export const isBlankRow = (row) => !row || row.every(isBlank);

/**
 * Columns a teacher fills in when raising a concern. Subject, level, teacher
 * and Previous Concern are left out: templates often fill those in advance,
 * and names are often lookups from the candidate number.
 */
export const ENTRY_COLUMNS = ['concern', 'date', 'teacherAction', 'teacherNotes', 'ptAction', 'ptNotes'];

/**
 * What a row below the header is:
 * - 'blank': nothing in it;
 * - 'concern': it has a valid candidate number, so it is counted;
 * - 'unlinked': something has been entered (a candidate number that isn't valid,
 *   or a concern, date, action or notes) but there is no valid candidate number.
 *   It is not counted, and its row number is listed so it can be fixed;
 * - 'template': not blank, but nothing has been entered (e.g. a row prepared
 *   with drop-downs and name lookups showing #N/A). Skipped.
 * @param {unknown[]} row
 * @param {Record<string, number|null>} mapping column key -> 0-based column
 */
export function rowKind(row, mapping) {
  if (isBlankRow(row)) return 'blank';
  const cell = (key) => (mapping[key] == null ? undefined : row[mapping[key]]);
  const cn = cell('candidateNumber');
  if (normaliseCandidateNumber(cn).value) return 'concern';
  if (!isBlankCell(cn) || ENTRY_COLUMNS.some((k) => !isBlankCell(cell(k)))) return 'unlinked';
  return 'template';
}

/** First non-blank cell of row 1, as text (the sheet's title). */
export function sheetTitle(data) {
  const cell = (data?.[0] ?? []).find((v) => !isBlank(v));
  if (cell == null) return '';
  return cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell).trim();
}

/** 0-based index of the first row that looks like the header row, or -1. */
export function findHeaderRow(data, maxRows = HEADER_SEARCH_ROWS) {
  const n = Math.min(data?.length ?? 0, maxRows);
  for (let i = 0; i < n; i++) if (isDepartmentHeaderRow(data[i])) return i;
  return -1;
}

/**
 * Summarise one sheet for the sheet picker.
 * @param {{ name: string, data: unknown[][], hidden?: boolean }} sheet
 */
export function summariseSheet({ name, data, hidden = false }) {
  const rows = data ?? [];
  const headerIndex = findHeaderRow(rows);
  const isDepartment = headerIndex >= 0;
  const nonBlankRows = rows.filter((r) => !isBlankRow(r)).length;
  // Concern rows only: blank and template rows (nothing entered yet) are not counted.
  const mapping = isDepartment ? matchHeaderRow(rows[headerIndex]).matched : null;
  const dataRows = isDepartment
    ? rows.slice(headerIndex + 1).filter((r) => rowKind(r, mapping) === 'concern').length
    : null;
  return {
    name,
    hidden: Boolean(hidden),
    title: sheetTitle(rows),
    isDepartment,
    headerRow: isDepartment ? headerIndex + 1 : null, // 1-based, as Excel shows it
    matchedColumns: isDepartment ? matchHeaderRow(rows[headerIndex]).count : 0,
    nonBlankRows,
    dataRows,
  };
}

/**
 * Summarise every sheet and choose the default selection:
 * department sheets are included, everything else is excluded.
 */
export function listSheets(sheets) {
  return sheets.map((s) => {
    const summary = summariseSheet(s);
    return { ...summary, included: summary.isDepartment };
  });
}

// ---- Selection helpers (return new arrays; the UI re-renders from them) ----

export const setIncluded = (list, name, included) =>
  list.map((s) => (s.name === name ? { ...s, included } : s));

export const selectAllDepartments = (list) =>
  list.map((s) => ({ ...s, included: s.isDepartment }));

export const selectOnly = (list, name) =>
  list.map((s) => ({ ...s, included: s.name === name }));

export const includedSheets = (list) => list.filter((s) => s.included);
