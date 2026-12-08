/**
 * Expected attainment-log columns and tolerant header matching.
 *
 * Column names are the same on every sheet (PLAN.md, Q3), but cells can carry
 * stray spaces, different capitalisation or hints such as "(Double click cell)".
 */

/** Canonical columns, in the order they appear in the school's workbook. */
export const EXPECTED_COLUMNS = [
  { key: 'candidateNumber', label: 'Candidate Number' },
  { key: 'knownAs', label: 'Known As' },
  { key: 'surname', label: 'Surname' },
  { key: 'subject', label: 'Subject' },
  { key: 'level', label: 'Level' },
  { key: 'teacher', label: 'Subject teacher' },
  { key: 'previousConcern', label: 'Previous Concern' },
  { key: 'concern', label: 'Attainment Concern' },
  { key: 'date', label: 'Date' },
  { key: 'teacherAction', label: 'Teacher Action' },
  { key: 'teacherNotes', label: 'Additional Teacher Notes' },
  { key: 'ptAction', label: 'PT Action' },
  { key: 'ptNotes', label: 'Additional PT Notes' },
];

/**
 * A row is a department header row only if it has the Candidate Number column
 * and at least this many expected columns in total. Lookup lists and class
 * lists share a few column names, but never this many.
 */
export const MIN_MATCHED_COLUMNS = 9;

/** How many rows from the top of a sheet are searched for the header row. */
export const HEADER_SEARCH_ROWS = 30;

/** Lower-case, drop "(...)" hints, turn punctuation into spaces, collapse spaces. */
export function normaliseHeader(value) {
  if (value == null) return '';
  return String(value)
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const BY_NORMALISED = new Map(EXPECTED_COLUMNS.map((c) => [normaliseHeader(c.label), c.key]));

/** Return the column key a header cell matches, or null. */
export function matchColumn(value) {
  return BY_NORMALISED.get(normaliseHeader(value)) ?? null;
}

/**
 * Match one row against the expected columns.
 * @returns {{ matched: Record<string, number>, count: number }} column key -> 0-based index
 */
export function matchHeaderRow(row) {
  const matched = {};
  (row ?? []).forEach((cell, i) => {
    const key = matchColumn(cell);
    if (key && !(key in matched)) matched[key] = i;
  });
  return { matched, count: Object.keys(matched).length };
}

/** True when a row looks like an attainment-log header row. */
export function isDepartmentHeaderRow(row) {
  const { matched, count } = matchHeaderRow(row);
  return 'candidateNumber' in matched && count >= MIN_MATCHED_COLUMNS;
}
