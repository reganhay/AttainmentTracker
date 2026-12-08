/**
 * Validation report for one sheet once its header row is chosen (PLAN.md, Stage 2).
 *
 * The report holds counts, Excel row numbers and category values only.
 * It never holds candidate numbers, names or notes.
 */
import { EXPECTED_COLUMNS } from './columns.js';
import { CATEGORIES, canonicalCategory, isBlankCell, normaliseCandidateNumber, parseDateCell } from './values.js';
import { isBlankRow, rowKind } from './sheets.js';

const LABEL = Object.fromEntries(EXPECTED_COLUMNS.map((c) => [c.key, c.label]));

/** Columns the dashboard cannot work without. */
export const REQUIRED_COLUMNS = ['candidateNumber'];

/**
 * @param {unknown[][]} data the whole sheet
 * @param {number} headerIndex 0-based header row
 * @param {Record<string, number|null>} mapping column key -> 0-based column
 */
export function validateSheet(data, headerIndex, mapping) {
  const body = (data ?? []).slice(headerIndex + 1);
  let last = -1;
  body.forEach((r, i) => { if (!isBlankRow(r)) last = i; });

  const report = {
    rowsRead: 0, // rows with a valid candidate number: the ones that are counted
    blankRowsSkipped: 0,
    templateRowsSkipped: 0, // not blank, but nothing entered (e.g. #N/A lookups and empty drop-downs)
    missingColumns: EXPECTED_COLUMNS.map((c) => c.key).filter((k) => mapping[k] == null),
    missingRequired: REQUIRED_COLUMNS.filter((k) => mapping[k] == null),
    candidate: { storedAsNumber: 0, leadingZeroRestored: [], missing: [], invalid: [] },
    dates: { real: 0, text: 0, serial: 0, missing: [], invalid: [] },
    unknownValues: [], // { key, label, value, count }
  };

  const unknown = new Map();
  const cell = (row, key) => (mapping[key] == null ? undefined : row?.[mapping[key]]);

  for (let i = 0; i <= last; i++) {
    const row = body[i];
    const kind = rowKind(row, mapping);
    if (kind === 'blank') { report.blankRowsSkipped++; continue; }
    if (kind === 'template') { report.templateRowsSkipped++; continue; }
    if (kind === 'concern') report.rowsRead++;
    const excelRow = headerIndex + 2 + i;

    if (mapping.candidateNumber != null) {
      const { issue } = normaliseCandidateNumber(cell(row, 'candidateNumber'));
      if (issue === 'number') report.candidate.storedAsNumber++;
      else if (issue === 'padded') report.candidate.leadingZeroRestored.push(excelRow);
      else if (issue === 'missing') report.candidate.missing.push(excelRow);
      else if (issue === 'invalid') report.candidate.invalid.push(excelRow);
    }

    if (mapping.date != null) {
      const v = cell(row, 'date');
      const parsed = parseDateCell(v);
      if (parsed) report.dates[parsed.kind === 'date' ? 'real' : parsed.kind]++;
      else if (isBlankCell(v)) report.dates.missing.push(excelRow);
      else report.dates.invalid.push(excelRow);
    }

    for (const key of Object.keys(CATEGORIES)) {
      if (mapping[key] == null) continue;
      const v = cell(row, key);
      if (isBlankCell(v) || canonicalCategory(key, v)) continue;
      const value = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim();
      const k = `${key}\u0000${value}`;
      unknown.set(k, { key, label: LABEL[key], value, count: (unknown.get(k)?.count ?? 0) + 1 });
    }
  }

  report.unknownValues = [...unknown.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return report;
}

/** 'error' blocks confirming the sheet; 'warning' is shown but allowed. */
export function reportLevel(report) {
  if (report.missingRequired.length || report.rowsRead === 0) return 'error';
  const c = report.candidate;
  const d = report.dates;
  if (c.missing.length || c.invalid.length || c.leadingZeroRestored.length || d.invalid.length || d.missing.length
    || report.unknownValues.length || report.missingColumns.length) return 'warning';
  return 'ok';
}
