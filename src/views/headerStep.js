/**
 * Step 3: confirm each included sheet's header row, map any missing columns
 * and review the validation report (PLAN.md, Stage 2).
 */
import { h } from './dom.js';
import { EXPECTED_COLUMNS } from '../ingest/columns.js';
import { columnLetter, headerChoices, sheetWidth } from '../ingest/headers.js';
import { formatDate } from '../ingest/values.js';
import { reportLevel, validateSheet } from '../ingest/validate.js';

export const PREVIEW_ROWS = 15;
const NAME_KEYS = ['knownAs', 'surname'];
const MAX_CELL = 32;
const LABEL = Object.fromEntries(EXPECTED_COLUMNS.map((c) => [c.key, c.label]));

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function rowList(rows, max = 8) {
  if (rows.length <= max) return rows.length > 1 ? `${rows.slice(0, -1).join(', ')} and ${rows.at(-1)}` : String(rows[0]);
  return `${rows.slice(0, max).join(', ')} and ${rows.length - max} more`;
}

function cellText(v) {
  if (v == null) return '';
  if (v instanceof Date) return formatDate(v);
  const s = String(v);
  return s.length > MAX_CELL ? `${s.slice(0, MAX_CELL - 1)}…` : s;
}

/** Status of one sheet for the sheet tabs and the summary. */
export function sheetStatus(config, data) {
  if (!config || config.headerIndex == null) return { level: 'error', text: 'Choose header row', report: null };
  const report = validateSheet(data, config.headerIndex, config.mapping);
  const level = reportLevel(report);
  if (config.confirmed) return { level: 'confirmed', text: `Row ${config.headerIndex + 1} confirmed`, report, issues: level };
  return { level, text: `Row ${config.headerIndex + 1}: check`, report };
}

function preview({ sheetIdx, data, config, showNames, rows, onHeaderRow }) {
  const width = Math.max(sheetWidth(data, rows), 1);
  const hi = config.headerIndex;
  const masked = new Set(showNames || hi == null ? [] : NAME_KEYS.map((k) => config.mapping[k]).filter((i) => i != null));
  const shown = data.slice(0, rows);
  const groupName = `header-row-${sheetIdx}`;

  return h('div', { class: 'table-wrap preview-wrap' },
    h('table', { class: 'preview', 'data-testid': 'preview' },
      h('caption', { class: 'visually-hidden' }, 'First rows of the sheet. Choose the row that holds the column headings.'),
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, 'Header?'),
        h('th', { scope: 'col' }, 'Row'),
        Array.from({ length: width }, (_, i) => h('th', { scope: 'col' }, columnLetter(i))))),
      h('tbody', {}, shown.map((row, r) => {
        const id = `hdr-${sheetIdx}-${r}`;
        const isHeader = r === hi;
        const cls = isHeader ? 'header-row' : (hi != null && r < hi ? 'above-header' : '');
        return h('tr', { class: cls, 'data-testid': 'preview-row', dataset: { row: String(r + 1) }, onclick: (e) => { if (e.target.tagName !== 'INPUT') onHeaderRow(r); } },
          h('td', { class: 'check' }, h('input', {
            type: 'radio', name: groupName, id, checked: isHeader,
            'aria-label': `Row ${r + 1} is the header row`,
            onchange: () => onHeaderRow(r),
          })),
          h('th', { scope: 'row', class: 'rownum' }, String(r + 1)),
          Array.from({ length: width }, (_, c) => {
            const v = row?.[c];
            if (hi != null && r > hi && masked.has(c) && v != null && String(v).trim() !== '') {
              return h('td', { class: 'masked', 'data-testid': 'masked-cell' }, '•••••');
            }
            const full = v instanceof Date ? formatDate(v) : (v == null ? '' : String(v));
            return h('td', { title: full.length > MAX_CELL ? full : null }, cellText(v));
          }),
        );
      })),
    ));
}

function mappingTable({ data, config, onMapping }) {
  const headerRow = data[config.headerIndex] ?? [];
  const choices = headerChoices(headerRow, sheetWidth(data, config.headerIndex + 20));
  return h('table', { class: 'mapping', 'data-testid': 'mapping' },
    h('caption', {}, 'Columns'),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Dashboard column'), h('th', { scope: 'col' }, 'Column in this sheet'))),
    h('tbody', {}, EXPECTED_COLUMNS.map(({ key, label }) => {
      const value = config.mapping[key];
      const id = `map-${key}`;
      return h('tr', { class: value == null ? 'unmapped' : '' },
        h('th', { scope: 'row' }, h('label', { for: id }, label), key === 'candidateNumber' ? h('span', { class: 'required' }, ' (required)') : null),
        h('td', {}, h('select', {
          id, 'data-testid': `map-${key}`,
          onchange: (e) => onMapping(key, e.target.value === '' ? null : Number(e.target.value)),
        },
        h('option', { value: '', selected: value == null }, '— Not in this sheet —'),
        choices.map((c) => h('option', { value: String(c.index), selected: c.index === value },
          `${c.letter}: ${c.text || '(blank heading)'}`)))),
      );
    })),
  );
}

function reportView(report) {
  const items = [];
  const add = (level, text) => items.push(h('li', { class: `report-${level}` }, text));
  const c = report.candidate;
  const d = report.dates;

  add(report.rowsRead ? 'ok' : 'error', `${plural(report.rowsRead, 'concern row')} read below the header row.`);
  if (report.blankRowsSkipped) add('info', `${plural(report.blankRowsSkipped, 'blank row')} skipped.`);
  if (report.templateRowsSkipped) add('info', `${plural(report.templateRowsSkipped, 'unused template row')} skipped (no candidate number and nothing entered yet).`);
  if (report.missingRequired.length) add('error', 'Candidate Number column not chosen. It is needed to link pupils across sheets.');
  const optionalMissing = report.missingColumns.filter((k) => !report.missingRequired.includes(k));
  if (optionalMissing.length) add('warning', `Not found in this sheet: ${optionalMissing.map((k) => LABEL[k]).join(', ')}.`);
  if (c.storedAsNumber) add('info', c.storedAsNumber === 1
    ? '1 candidate number stored as a number; it will be read as text.'
    : `${c.storedAsNumber} candidate numbers stored as numbers; they will be read as text.`);
  if (c.leadingZeroRestored.length) add('warning', `Candidate numbers that lost their leading zero (restored): row${c.leadingZeroRestored.length === 1 ? '' : 's'} ${rowList(c.leadingZeroRestored)}.`);
  if (c.missing.length) add('warning', `Something entered but no candidate number, so not counted: row${c.missing.length === 1 ? '' : 's'} ${rowList(c.missing)}.`);
  if (c.invalid.length) add('warning', `Candidate number is not 9 digits: row${c.invalid.length === 1 ? '' : 's'} ${rowList(c.invalid)}.`);
  if (d.text || d.serial) add('info', `${plural(d.text + d.serial, 'date')} typed as text or a number; understood correctly.`);
  if (d.missing.length) add('warning', `No date: row${d.missing.length === 1 ? '' : 's'} ${rowList(d.missing)}.`);
  if (d.invalid.length) add('warning', `Date not understood, or a year that can't be right: row${d.invalid.length === 1 ? '' : 's'} ${rowList(d.invalid)}.`);
  // A typed Attainment Concern column has many different entries: one line, not a warning each.
  const typedConcerns = report.unknownValues.filter((u) => u.key === 'concern');
  const unknown = typedConcerns.length > 5 ? report.unknownValues.filter((u) => u.key !== 'concern') : report.unknownValues;
  if (typedConcerns.length > 5) add('info', `Attainment Concern is typed in (${typedConcerns.length} different entries). The dashboard groups it into themes.`);
  for (const u of unknown.slice(0, 10)) add('warning', `${u.label}: unexpected value "${u.value}" (${plural(u.count, 'row')}).`);
  if (unknown.length > 10) add('warning', `${unknown.length - 10} more unexpected values.`);

  return h('div', { class: 'report', 'data-testid': 'report' },
    h('h4', {}, 'Data check'),
    h('ul', {}, items));
}

/**
 * @param {{
 *   sheets: { name: string, isDepartment: boolean }[], // included sheets only
 *   configs: Record<string, any>, dataByName: Record<string, unknown[][]>,
 *   current: string, showNames: boolean, previewRows: Record<string, number>, notes: string[],
 *   onSelectSheet, onHeaderRow, onMapping, onConfirm, onConfirmAll, onToggleNames, onMoreRows,
 *   onBack, onSaveProfile, onContinue, saveMessage: string|null,
 * }} o
 */
export function renderHeaderStep(o) {
  const statuses = Object.fromEntries(o.sheets.map((s) => [s.name, sheetStatus(o.configs[s.name], o.dataByName[s.name])]));
  const confirmedCount = o.sheets.filter((s) => o.configs[s.name]?.confirmed).length;
  const allConfirmed = confirmedCount === o.sheets.length;
  const sheetIdx = Math.max(0, o.sheets.findIndex((s) => s.name === o.current));
  const sheet = o.sheets[sheetIdx];
  const data = o.dataByName[sheet.name] ?? [];
  const config = o.configs[sheet.name];
  const status = statuses[sheet.name];
  const report = status.report;
  const blocking = !report || reportLevel(report) === 'error';
  const rows = Math.min(data.length, o.previewRows[sheet.name] ?? Math.max(PREVIEW_ROWS, (config.headerIndex ?? 0) + 6));
  const readyToConfirmAll = o.sheets.some((s) => !o.configs[s.name]?.confirmed
    && statuses[s.name].report && ['ok', 'warning'].includes(statuses[s.name].level) && o.configs[s.name]?.suggested?.confident !== false);

  let hint;
  if (config.fromProfile) hint = `Header row ${config.headerIndex + 1} comes from your settings profile.`;
  else if (config.suggested?.confident) hint = `Suggested header row: ${config.suggested.index + 1} (${config.suggested.count} of ${EXPECTED_COLUMNS.length} columns recognised).`;
  else if (config.suggested?.index >= 0) hint = `This sheet doesn't look like an attainment log. Row ${config.suggested.index + 1} is the closest match; check it carefully.`;
  else hint = 'No header row found. Choose the row that holds the column headings.';

  return h('section', { class: 'card', 'aria-labelledby': 'headers-heading', 'data-testid': 'header-step' },
    h('div', { class: 'card-head' },
      h('h2', { id: 'headers-heading', tabindex: '-1' }, '3. Confirm header rows'),
      h('button', { type: 'button', class: 'link', onclick: o.onBack, 'data-testid': 'back-to-sheets' }, 'Back to sheets'),
    ),
    h('p', { class: 'muted' }, 'For each sheet, check the highlighted row holds the column headings. If not, choose the right row. Names are hidden in this preview.'),
    o.notes?.length ? h('div', { class: 'warning', role: 'status', 'data-testid': 'profile-notes' },
      h('strong', {}, 'Settings profile applied.'), h('ul', {}, o.notes.map((n) => h('li', {}, n)))) : null,

    h('div', { class: 'sheet-tabs', role: 'group', 'aria-label': 'Sheets' }, o.sheets.map((s, i) => {
      const st = statuses[s.name];
      return h('button', {
        type: 'button', id: `tab-${i}`, class: `sheet-tab status-${st.level}${s.name === sheet.name ? ' current' : ''}`,
        'aria-current': s.name === sheet.name ? 'true' : null, 'data-testid': 'sheet-tab', dataset: { sheet: s.name },
        onclick: () => o.onSelectSheet(s.name),
      }, h('span', { class: 'tab-name' }, s.name), h('span', { class: 'tab-status' }, st.level === 'confirmed' ? `✓ ${st.text}` : st.text));
    })),

    h('div', { class: 'sheet-panel', 'data-testid': 'sheet-panel', dataset: { sheet: sheet.name } },
      h('h3', {}, sheet.name),
      h('p', { 'data-testid': 'header-hint' }, hint),
      h('label', { class: 'toggle' },
        h('input', { type: 'checkbox', id: 'show-names', checked: o.showNames, onchange: (e) => o.onToggleNames(e.target.checked), 'data-testid': 'show-names' }),
        ' Show names in preview'),
      preview({ sheetIdx, data, config, showNames: o.showNames, rows, onHeaderRow: (r) => o.onHeaderRow(sheet.name, r) }),
      rows < data.length
        ? h('button', { type: 'button', id: 'more-rows', class: 'link', onclick: () => o.onMoreRows(sheet.name, rows + PREVIEW_ROWS) }, `Show ${Math.min(PREVIEW_ROWS, data.length - rows)} more rows`)
        : null,

      config.headerIndex != null
        ? h('div', { class: 'panel-columns' },
          mappingTable({ data, config, onMapping: (k, v) => o.onMapping(sheet.name, k, v) }),
          reportView(report))
        : null,

      h('div', { class: 'actions' },
        config.confirmed
          ? h('span', { class: 'confirmed-note', 'data-testid': 'confirmed-note' }, `✓ Header row ${config.headerIndex + 1} confirmed`)
          : h('button', {
            type: 'button', id: 'confirm-sheet', class: 'primary', disabled: blocking, 'data-testid': 'confirm-sheet',
            onclick: () => o.onConfirm(sheet.name),
          }, config.headerIndex == null ? 'Choose a header row first' : `Confirm header row ${config.headerIndex + 1} for ${sheet.name}`),
      ),
    ),

    h('div', { class: 'actions step-footer' },
      h('span', { 'data-testid': 'confirmed-count', 'data-announce': '' }, `${confirmedCount} of ${o.sheets.length} sheets confirmed`),
      readyToConfirmAll && !allConfirmed
        ? h('button', { type: 'button', id: 'confirm-all', class: 'secondary', onclick: o.onConfirmAll, 'data-testid': 'confirm-all' }, 'Confirm all suggested rows')
        : null,
      h('button', { type: 'button', id: 'save-profile', class: 'secondary', disabled: !allConfirmed, onclick: o.onSaveProfile, 'data-testid': 'save-profile' }, 'Save settings profile'),
      h('button', { type: 'button', id: 'continue-dashboard', class: 'primary', disabled: !allConfirmed, onclick: o.onContinue, 'data-testid': 'continue-dashboard' }, 'Continue'),
    ),
    o.saveMessage ? h('p', { class: 'muted small', role: 'status', 'data-testid': 'save-message' }, o.saveMessage) : null,
  );
}
