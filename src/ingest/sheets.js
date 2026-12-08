/**
 * Sheet listing and department-sheet detection (PLAN.md, Stage 1).
 * Pure functions: they take sheet data already read into memory.
 */
import { HEADER_SEARCH_ROWS, isDepartmentHeaderRow, matchHeaderRow } from './columns.js';

const isBlank = (v) => v == null || (typeof v === 'string' && v.trim() === '');
export const isBlankRow = (row) => !row || row.every(isBlank);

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
  const dataRows = isDepartment
    ? rows.slice(headerIndex + 1).filter((r) => !isBlankRow(r)).length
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
