/**
 * Step 3: confirm each included sheet's header row (PLAN.md, Stage 2).
 *
 * Kept simple for a non-technical user: the main choice is "Confirm all
 * suggested rows" or "Confirm one at a time". Column mapping is optional and
 * hidden under "Advanced: check columns". The data check is a dashboard tab.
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

/** Why a header row can't be confirmed, in plain words (or null if it can). */
function blockingReason(config, report) {
  if (config.headerIndex == null) return 'Choose the row that holds the column headings.';
  if (report.missingRequired.length) return `Row ${config.headerIndex + 1} has no Candidate Number column. Choose the row with the column headings (or set the column under “Advanced: check columns”).`;
  if (report.rowsRead === 0) return `No rows with a candidate number were found below row ${config.headerIndex + 1}.`;
  return null;
}

/** The hint above the preview: where the suggested row came from. */
function hintFor(config) {
  if (config.fromProfile) return `Header row ${config.headerIndex + 1} comes from your settings profile.`;
  if (config.suggested?.confident) return `Suggested header row: ${config.suggested.index + 1} (${config.suggested.count} of ${EXPECTED_COLUMNS.length} columns recognised).`;
  if (config.suggested?.index >= 0) return `This sheet doesn't look like an attainment log. Row ${config.suggested.index + 1} is the closest match; check it carefully.`;
  return 'No header row found. Choose the row that holds the column headings.';
}

/**
 * @param {{
 *   sheets: { name: string, isDepartment: boolean }[], // included sheets only
 *   configs: Record<string, any>, dataByName: Record<string, unknown[][]>,
 *   current: string, mode: 'summary'|'one', showColumns: boolean, showNames: boolean, previewRows: Record<string, number>, notes: string[],
 *   onSelectSheet, onHeaderRow, onMapping, onConfirm, onConfirmAll, onMode, onToggleColumns, onToggleNames, onMoreRows,
 *   onBack, onSaveProfile, onContinue, saveMessage: string|null,
 * }} o
 */
export function renderHeaderStep(o) {
  const statuses = Object.fromEntries(o.sheets.map((s) => [s.name, sheetStatus(o.configs[s.name], o.dataByName[s.name])]));
  const confirmedCount = o.sheets.filter((s) => o.configs[s.name]?.confirmed).length;
  const allConfirmed = confirmedCount === o.sheets.length;
  const canConfirm = (s) => !o.configs[s.name]?.confirmed && statuses[s.name].report
    && ['ok', 'warning'].includes(statuses[s.name].level) && o.configs[s.name]?.suggested?.confident !== false;
  const readyToConfirmAll = o.sheets.filter(canConfirm);
  const needChecking = o.sheets.filter((s) => !o.configs[s.name]?.confirmed && !canConfirm(s));

  const footer = h('div', { class: 'actions step-footer' },
    h('span', { 'data-testid': 'confirmed-count', 'data-announce': '' }, `${confirmedCount} of ${o.sheets.length} sheets confirmed`),
    h('button', { type: 'button', id: 'save-profile', class: 'secondary', disabled: !allConfirmed, onclick: o.onSaveProfile, 'data-testid': 'save-profile' }, 'Save settings profile'),
    h('button', { type: 'button', id: 'continue-dashboard', class: `primary${allConfirmed ? ' big' : ''}`, disabled: !allConfirmed, onclick: o.onContinue, 'data-testid': 'continue-dashboard' },
      allConfirmed ? 'Continue' : 'Continue (confirm every sheet first)'));

  return h('section', { class: 'card', 'aria-labelledby': 'headers-heading', 'data-testid': 'header-step', 'data-mode': o.mode },
    h('div', { class: 'card-head' },
      h('h2', { id: 'headers-heading', tabindex: '-1' }, '3. Confirm header rows'),
      h('button', { type: 'button', class: 'link', onclick: o.onBack, 'data-testid': 'back-to-sheets' }, 'Back to sheets'),
    ),
    o.notes?.length ? h('div', { class: 'warning', role: 'status', 'data-testid': 'profile-notes' },
      h('strong', {}, 'Settings profile applied.'), h('ul', {}, o.notes.map((n) => h('li', {}, n)))) : null,
    o.mode === 'one'
      ? oneAtATime(o, statuses)
      : summary(o, { statuses, allConfirmed, readyToConfirmAll, needChecking }),
    footer,
    o.saveMessage ? h('p', { class: 'muted small', role: 'status', 'data-testid': 'save-message' }, o.saveMessage) : null,
  );
}

/** The first view: every sheet's suggested header row, and the two big choices. */
function summary(o, { statuses, allConfirmed, readyToConfirmAll, needChecking }) {
  const rows = o.sheets.map((s, i) => {
    const c = o.configs[s.name];
    const st = statuses[s.name];
    let status;
    if (c.confirmed) status = h('span', { class: 'status-done' }, h('span', { 'aria-hidden': 'true' }, '✓ '), 'Confirmed');
    else if (needChecking.includes(s)) status = h('span', { class: 'status-check' }, h('span', { 'aria-hidden': 'true' }, '! '), 'Needs checking');
    else status = h('span', { class: 'status-suggested' }, 'Suggested, not yet confirmed');
    return h('tr', { 'data-testid': 'header-summary-row', dataset: { sheet: s.name } },
      h('th', { scope: 'row' }, s.name),
      h('td', { class: 'num' }, c.headerIndex == null ? 'Not found' : `Row ${c.headerIndex + 1}`),
      h('td', {}, status),
      h('td', {}, h('button', {
        type: 'button', id: `check-sheet-${i}`, class: 'link', 'data-testid': 'check-sheet',
        'data-focus-after': 'sheet-heading', onclick: () => o.onMode('one', s.name),
      }, c.confirmed ? 'Look again' : 'Check', h('span', { class: 'visually-hidden' }, ` the header row for ${s.name}`))));
  });

  let actions;
  if (allConfirmed) {
    actions = h('div', { class: 'big-actions done', 'data-testid': 'all-confirmed' },
      h('p', { class: 'big-actions-lead' }, h('span', { 'aria-hidden': 'true' }, '✓ '), `All ${plural(o.sheets.length, 'sheet')} confirmed. Choose Continue to see what was found.`));
  } else {
    const n = readyToConfirmAll.length;
    actions = h('div', { class: 'big-actions', 'data-testid': 'header-actions' },
      h('p', { class: 'big-actions-lead' }, n
        ? `The header row was found on ${n === o.sheets.length ? `all ${plural(n, 'sheet')}` : `${n} of ${plural(o.sheets.length, 'sheet')}`}. Is it right?`
        : 'Some sheets need their header row choosing.'),
      h('div', { class: 'big-buttons' },
        n ? h('button', { type: 'button', id: 'confirm-all', class: 'primary big', 'data-testid': 'confirm-all', 'data-focus-after': 'continue-dashboard confirm-one', onclick: o.onConfirmAll },
          `Confirm all suggested rows (${n})`) : null,
        h('button', { type: 'button', id: 'confirm-one', class: `${n ? 'secondary' : 'primary'} big`, 'data-testid': 'confirm-one', 'data-focus-after': 'sheet-heading', onclick: () => o.onMode('one') },
          'Confirm one at a time')),
      h('p', { class: 'muted small' }, n
        ? 'Confirm all if you trust the suggestions (they usually are right). Or look at each sheet first: you will see its first rows with the header row highlighted.'
        : 'You will see each sheet\'s first rows and click the row with the column headings.'),
      needChecking.length
        ? h('p', { class: 'warning', 'data-testid': 'need-checking' },
          `${needChecking.map((s) => s.name).join(', ')} ${needChecking.length === 1 ? 'needs' : 'need'} checking one at a time${n ? ' after confirming the others' : ''}.`)
        : null);
  }

  return [
    h('p', {}, 'Each sheet has a row with the column headings (Candidate Number, Known As, Surname, …). The dashboard has found it for you: check it and confirm.'),
    actions,
    h('div', { class: 'table-wrap' },
      h('table', { class: 'data header-summary', 'data-testid': 'header-summary' },
        h('caption', { class: 'visually-hidden' }, 'Header row for each sheet'),
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col' }, 'Sheet'), h('th', { scope: 'col', class: 'num' }, 'Header row'),
          h('th', { scope: 'col' }, 'Status'), h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Action')))),
        h('tbody', {}, rows))),
  ];
}

/** One sheet at a time: the preview with the header row highlighted, and the optional column check. */
function oneAtATime(o, statuses) {
  const sheetIdx = Math.max(0, o.sheets.findIndex((s) => s.name === o.current));
  const sheet = o.sheets[sheetIdx];
  const data = o.dataByName[sheet.name] ?? [];
  const config = o.configs[sheet.name];
  const report = statuses[sheet.name].report;
  const reason = report ? blockingReason(config, report) : blockingReason(config, null);
  const rows = Math.min(data.length, o.previewRows[sheet.name] ?? Math.max(PREVIEW_ROWS, (config.headerIndex ?? 0) + 6));
  const missing = report ? report.missingColumns.filter((k) => !report.missingRequired.includes(k)) : [];
  const nextName = o.sheets.slice(sheetIdx + 1).concat(o.sheets.slice(0, sheetIdx)).find((s) => !o.configs[s.name]?.confirmed && s.name !== sheet.name)?.name;

  return [
    h('p', { class: 'muted' },
      'Check the highlighted row holds the column headings. If not, click the right row. Names are hidden in this preview. ',
      h('button', { type: 'button', class: 'link', id: 'header-summary-link', 'data-testid': 'header-summary-link', 'data-focus-after': 'confirm-all confirm-one continue-dashboard', onclick: () => o.onMode('summary') }, 'Back to all sheets')),
    h('div', { class: 'sheet-tabs', role: 'group', 'aria-label': 'Sheets' }, o.sheets.map((s, i) => {
      const st = statuses[s.name];
      return h('button', {
        type: 'button', id: `tab-${i}`, class: `sheet-tab status-${st.level}${s.name === sheet.name ? ' current' : ''}`,
        'aria-current': s.name === sheet.name ? 'true' : null, 'data-testid': 'sheet-tab', dataset: { sheet: s.name },
        onclick: () => o.onSelectSheet(s.name),
      }, h('span', { class: 'tab-name' }, s.name), h('span', { class: 'tab-status' }, st.level === 'confirmed' ? `✓ ${st.text}` : st.text));
    })),

    h('div', { class: 'sheet-panel', 'data-testid': 'sheet-panel', dataset: { sheet: sheet.name } },
      h('h3', { id: 'sheet-heading', tabindex: '-1' }, sheet.name),
      h('p', { 'data-testid': 'header-hint' }, hintFor(config)),
      h('label', { class: 'toggle' },
        h('input', { type: 'checkbox', id: 'show-names', checked: o.showNames, onchange: (e) => o.onToggleNames(e.target.checked), 'data-testid': 'show-names' }),
        ' Show names in preview'),
      preview({ sheetIdx, data, config, showNames: o.showNames, rows, onHeaderRow: (r) => o.onHeaderRow(sheet.name, r) }),
      rows < data.length
        ? h('button', { type: 'button', id: 'more-rows', class: 'link', onclick: () => o.onMoreRows(sheet.name, rows + PREVIEW_ROWS) }, `Show ${Math.min(PREVIEW_ROWS, data.length - rows)} more rows`)
        : null,

      reason && !config.confirmed ? h('p', { class: 'error', 'data-testid': 'header-problem' }, reason) : null,

      h('div', { class: 'actions confirm-row' },
        config.confirmed
          ? h('span', { class: 'confirmed-note', 'data-testid': 'confirmed-note' }, `✓ Header row ${config.headerIndex + 1} confirmed`)
          : h('button', {
            type: 'button', id: 'confirm-sheet', class: 'primary big', disabled: Boolean(reason), 'data-testid': 'confirm-sheet', 'data-focus-after': 'continue-dashboard sheet-heading',
            onclick: () => o.onConfirm(sheet.name),
          }, config.headerIndex == null ? 'Choose a header row first' : `Confirm row ${config.headerIndex + 1} for ${sheet.name}${nextName ? ' and go to the next sheet' : ''}`)),

      config.headerIndex != null
        ? h('div', { class: 'advanced' },
          h('button', {
            type: 'button', id: 'toggle-columns', class: 'link disclosure', 'data-testid': 'toggle-columns',
            'aria-expanded': String(o.showColumns), 'aria-controls': 'columns-panel', onclick: () => o.onToggleColumns(!o.showColumns),
          }, h('span', { 'aria-hidden': 'true' }, o.showColumns ? '▾ ' : '▸ '), 'Advanced: check columns',
          missing.length ? ` (${plural(missing.length, 'column')} not found)` : ' (all found)'),
          o.showColumns
            ? h('div', { id: 'columns-panel', class: 'columns-panel', 'data-testid': 'columns-panel' },
              h('p', { class: 'muted small' }, 'The columns usually match the dashboard already. Change one only if it has been matched to the wrong column.'),
              missing.length ? h('p', { class: 'warning small', 'data-testid': 'columns-note' }, `Not found in this sheet: ${missing.map((k) => LABEL[k]).join(', ')}.`) : null,
              mappingTable({ data, config, onMapping: (k, v) => o.onMapping(sheet.name, k, v) }))
            : null)
        : null,
    ),
  ];
}
