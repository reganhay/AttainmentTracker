/**
 * Header-row suggestion and column mapping (PLAN.md, Stage 2).
 */
import { EXPECTED_COLUMNS, HEADER_SEARCH_ROWS, isDepartmentHeaderRow, matchColumn, matchHeaderRow } from './columns.js';

/** 0 -> A, 25 -> Z, 26 -> AA */
export function columnLetter(index) {
  let s = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** 'A' -> 0, 'AA' -> 26; null if not a column letter. */
export function columnIndex(letter) {
  if (typeof letter !== 'string' || !/^[A-Z]{1,3}$/.test(letter)) return null;
  return [...letter].reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0) - 1;
}

/**
 * Suggest the header row.
 * The first row that looks like a full attainment-log header wins ("confident").
 * Otherwise the row with the most recognised headings (at least 2) is offered
 * as a weaker hint, for sheets the user included by hand.
 * @returns {{ index: number, count: number, confident: boolean }} index is 0-based, -1 if none
 */
export function suggestHeaderRow(data, maxRows = HEADER_SEARCH_ROWS) {
  let best = { index: -1, count: 0, confident: false };
  const n = Math.min(data?.length ?? 0, maxRows);
  for (let i = 0; i < n; i++) {
    const { count } = matchHeaderRow(data[i]);
    if (isDepartmentHeaderRow(data[i])) return { index: i, count, confident: true };
    if (count >= 2 && count > best.count) best = { index: i, count, confident: false };
  }
  return best;
}

/**
 * Map expected columns to the header row's cells.
 * @returns {{ mapping: Record<string, number|null>, duplicates: { key: string, indexes: number[] }[] }}
 */
export function autoMapColumns(headerRow) {
  const found = {};
  (headerRow ?? []).forEach((cell, i) => {
    const key = matchColumn(cell);
    if (key) (found[key] ??= []).push(i);
  });
  const mapping = Object.fromEntries(EXPECTED_COLUMNS.map((c) => [c.key, found[c.key]?.[0] ?? null]));
  const duplicates = Object.entries(found).filter(([, ix]) => ix.length > 1).map(([key, indexes]) => ({ key, indexes }));
  return { mapping, duplicates };
}

/** The header row's columns as choices for a mapping drop-down. */
export function headerChoices(headerRow, width = 0) {
  const n = Math.max(headerRow?.length ?? 0, width);
  const out = [];
  for (let i = 0; i < n; i++) {
    const v = headerRow?.[i];
    const text = v == null ? '' : String(v).trim();
    out.push({ index: i, letter: columnLetter(i), text });
  }
  return out;
}

/** Widest row in the first `rows` rows (to size previews and choices). */
export const sheetWidth = (data, rows = Infinity) =>
  (data ?? []).slice(0, rows).reduce((w, r) => Math.max(w, r?.length ?? 0), 0);

/**
 * A header configuration for one sheet, starting from the suggestion.
 * @returns {{ headerIndex: number|null, mapping: Record<string, number|null>, confirmed: boolean, suggested: ReturnType<typeof suggestHeaderRow> }}
 */
export function initialHeaderConfig(data) {
  const suggested = suggestHeaderRow(data);
  if (suggested.index < 0) {
    return { headerIndex: null, mapping: Object.fromEntries(EXPECTED_COLUMNS.map((c) => [c.key, null])), confirmed: false, suggested };
  }
  return { headerIndex: suggested.index, mapping: autoMapColumns(data[suggested.index]).mapping, confirmed: false, suggested };
}

/** Change the header row: the mapping is worked out again and the sheet needs confirming again. */
export function withHeaderRow(config, data, headerIndex) {
  return { ...config, headerIndex, mapping: autoMapColumns(data[headerIndex]).mapping, confirmed: false };
}

/** Change one column mapping (index or null for "not in this sheet"). */
export function withMapping(config, key, index) {
  return { ...config, mapping: { ...config.mapping, [key]: index }, confirmed: false };
}
