/**
 * The combined concern table (PLAN.md, Stage 3).
 *
 * Every included sheet is read below its confirmed header row and turned into
 * one in-memory list of concern rows. Nothing is written anywhere (rules P2–P4).
 */
import { EXPECTED_COLUMNS } from '../ingest/columns.js';
import { CATEGORIES, canonicalCategory, isBlankCell, normaliseCandidateNumber, parseDateCell } from '../ingest/values.js';
import { isBlankRow } from '../ingest/sheets.js';

/** Shown in place of a blank PT Action: a PT has not yet responded. */
export const AWAITING_PT = 'Awaiting PT';

/** Level order, lowest first (N3 = 0 … Advanced Higher = 4). */
export const LEVEL_ORDER = CATEGORIES.level;
export const levelRank = (level) => {
  const i = LEVEL_ORDER.indexOf(level);
  return i < 0 ? null : i;
};

/** Trim and collapse inner spaces; blank becomes null. Dates become yyyy-mm-dd. */
export function cleanText(v) {
  if (isBlankCell(v)) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  return String(v).replace(/\s+/g, ' ').trim();
}

/** Free text (notes): trimmed, but line breaks and spacing inside are kept. */
export function cleanNote(v) {
  if (isBlankCell(v)) return null;
  if (v instanceof Date) return cleanText(v);
  return String(v).trim();
}

/** A known category value in its usual spelling, otherwise the cleaned text as entered. */
function category(key, v) {
  if (isBlankCell(v)) return null;
  return canonicalCategory(key, v) ?? cleanText(v);
}

/**
 * Normalise one data row.
 * @param {unknown[]} raw the sheet row
 * @param {Record<string, number|null>} mapping column key -> 0-based column
 * @param {{ department: string, excelRow: number }} where
 */
export function normaliseRow(raw, mapping, { department, excelRow }) {
  const cell = (key) => (mapping[key] == null ? undefined : raw?.[mapping[key]]);
  const cn = normaliseCandidateNumber(cell('candidateNumber'));
  const dateCell = cell('date');
  const parsed = parseDateCell(dateCell);
  const level = category('level', cell('level'));
  const ptAction = category('ptAction', cell('ptAction'));
  return {
    id: `${department}!${excelRow}`, // stable: same sheet and row give the same id
    department,
    excelRow,
    candidateNumber: cn.value,
    candidateIssue: cn.issue === 'number' ? null : cn.issue,
    knownAs: cleanText(cell('knownAs')),
    surname: cleanText(cell('surname')),
    subject: cleanText(cell('subject')),
    level,
    levelRank: levelRank(level),
    teacher: cleanText(cell('teacher')),
    previousConcern: category('previousConcern', cell('previousConcern')),
    concern: category('concern', cell('concern')),
    date: parsed?.date ?? null,
    dateIssue: parsed ? null : (isBlankCell(dateCell) ? 'missing' : 'invalid'),
    teacherAction: category('teacherAction', cell('teacherAction')),
    teacherNotes: cleanNote(cell('teacherNotes')),
    ptAction,
    awaitingPt: ptAction == null,
    ptActionLabel: ptAction ?? AWAITING_PT,
    ptNotes: cleanNote(cell('ptNotes')),
  };
}

/**
 * Read one confirmed sheet into concern rows.
 * @param {{ name: string, data: unknown[][], headerIndex: number, mapping: Record<string, number|null> }} sheet
 */
export function sheetConcerns({ name, data, headerIndex, mapping }) {
  const out = [];
  (data ?? []).slice(headerIndex + 1).forEach((raw, i) => {
    if (isBlankRow(raw)) return;
    out.push(normaliseRow(raw, mapping, { department: name, excelRow: headerIndex + 2 + i }));
  });
  return out;
}

/** All included sheets, in sheet order, as one list. */
export const combineSheets = (sheets) => sheets.flatMap(sheetConcerns);

/** The fields compared when looking for duplicate rows (the sheet and every column, not the row number). */
export const CONTENT_FIELDS = ['department', ...EXPECTED_COLUMNS.map((c) => c.key)];
