/**
 * The data check: what was read from each sheet and anything to fix in the
 * workbook (missing candidate numbers, unreadable dates, name clashes,
 * template rows skipped...). Shown as its own tab on the dashboard.
 *
 * Counts, sheet names, Excel row numbers and category values only: never
 * names, candidate numbers or notes, so it is safe on a shared screen.
 */
import { h } from './dom.js';
import { EXPECTED_COLUMNS } from '../ingest/columns.js';
import { qualityItems } from './readyScreen.js';

const LABEL = Object.fromEntries(EXPECTED_COLUMNS.map((c) => [c.key, c.label]));
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

export function rowList(rows, max = 8) {
  if (rows.length <= max) return rows.length > 1 ? `${rows.slice(0, -1).join(', ')} and ${rows.at(-1)}` : String(rows[0]);
  return `${rows.slice(0, max).join(', ')} and ${rows.length - max} more`;
}

/**
 * The items of one sheet's report (see ingest/validate.js), in reading order.
 * @returns {{ level: 'ok'|'info'|'warning'|'error', text: string }[]}
 */
export function reportItems(report) {
  const items = [];
  const add = (level, text) => items.push({ level, text });
  const c = report.candidate;
  const d = report.dates;
  const rowsWord = (list) => `row${list.length === 1 ? '' : 's'} ${rowList(list)}`;

  add(report.rowsRead ? 'ok' : 'error', `${plural(report.rowsRead, 'concern row')} read below the header row.`);
  if (report.blankRowsSkipped) add('info', `${plural(report.blankRowsSkipped, 'blank row')} skipped.`);
  if (report.templateRowsSkipped) add('info', `${plural(report.templateRowsSkipped, 'unused template row')} skipped (no candidate number and nothing entered yet).`);
  if (report.missingRequired.length) add('error', 'Candidate Number column not chosen. It is needed to link pupils across sheets.');
  const optionalMissing = report.missingColumns.filter((k) => !report.missingRequired.includes(k));
  if (optionalMissing.length) add('warning', `Not found in this sheet: ${optionalMissing.map((k) => LABEL[k]).join(', ')}.`);
  if (c.storedAsNumber) add('info', c.storedAsNumber === 1
    ? '1 candidate number stored as a number; it will be read as text.'
    : `${c.storedAsNumber} candidate numbers stored as numbers; they will be read as text.`);
  if (c.leadingZeroRestored.length) add('warning', `Candidate numbers that lost their leading zero (restored): ${rowsWord(c.leadingZeroRestored)}.`);
  if (c.missing.length) add('warning', `Something entered but no candidate number, so not counted: ${rowsWord(c.missing)}.`);
  if (c.invalid.length) add('warning', `Candidate number is not 9 digits: ${rowsWord(c.invalid)}.`);
  if (d.text || d.serial) add('info', `${plural(d.text + d.serial, 'date')} typed as text or a number; understood correctly.`);
  if (d.missing.length) add('warning', `No date: ${rowsWord(d.missing)}.`);
  if (d.invalid.length) add('warning', `Date not understood, or a year that can't be right: ${rowsWord(d.invalid)}.`);
  // A typed Attainment Concern column has many different entries: one line, not a warning each.
  const typedConcerns = report.unknownValues.filter((u) => u.key === 'concern');
  const unknown = typedConcerns.length > 5 ? report.unknownValues.filter((u) => u.key !== 'concern') : report.unknownValues;
  if (typedConcerns.length > 5) add('info', `Attainment Concern is typed in (${typedConcerns.length} different entries). The dashboard groups it into themes.`);
  for (const u of unknown.slice(0, 10)) add('warning', `${u.label}: unexpected value "${u.value}" (${plural(u.count, 'row')}).`);
  if (unknown.length > 10) add('warning', `${unknown.length - 10} more unexpected values.`);
  return items;
}

const itemList = (items, testid) => h('ul', { 'data-testid': testid },
  items.map((it) => h('li', { class: `report-${it.level}`, 'data-testid': it.testid ?? null }, it.text)));

/**
 * The Data check tab: problems across sheets first (name clashes, duplicates...), then each sheet.
 * @param {{ model: object }} o  model.checks: [{ name, headerRow, report }] from the confirmed sheets
 */
export function dataCheckView({ model }) {
  const sheets = model.checks ?? [];
  const toFix = sheets.filter((s) => reportItems(s.report).some((it) => it.level === 'warning' || it.level === 'error')).length;
  return h('div', { class: 'data-check', 'data-testid': 'data-check' },
    h('p', { class: 'muted' },
      'What was read from the workbook, and anything to fix there. Rows are given by sheet and row number as Excel shows them. ',
      'This tab is not affected by the filters.'),
    h('section', { class: 'chart report', 'aria-labelledby': 'dc-all-heading' },
      h('h3', { id: 'dc-all-heading', class: 'chart-title' }, 'Across all sheets'),
      itemList(qualityItems(model), 'quality')),
    h('h3', { class: 'section-head' }, `Each sheet${toFix ? ` (${plural(toFix, 'sheet')} with something to check)` : ''}`),
    h('div', { class: 'dc-sheets' }, sheets.map((s, i) => h('section', {
      class: 'chart report', 'data-testid': 'report', 'data-sheet': s.name, 'aria-labelledby': `dc-sheet-${i}`,
    },
    h('h4', { id: `dc-sheet-${i}` }, s.name, h('span', { class: 'muted small dc-header-row' }, ` · header row ${s.headerRow}`)),
    itemList(reportItems(s.report))))));
}
