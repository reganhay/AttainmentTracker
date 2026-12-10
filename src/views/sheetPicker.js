/**
 * Step 2: choose which sheets to include (PLAN.md, Stage 1).
 * Department sheets are ticked by default; other sheets are not.
 */
import { h } from './dom.js';
import { DEPARTMENTS } from '../ingest/departments.js';
import { includedSheets, selectAllDepartments, selectOnly, setIncluded } from '../ingest/sheets.js';

// The department last chosen in "Only my department" (a sheet name, not pupil data).
let onlyChoice = null;

/**
 * @param {{
 *   fileName: string,
 *   sheets: ReturnType<import('../ingest/sheets.js').listSheets>,
 *   onChange: (sheets: any[]) => void,
 *   onContinue: () => void,
 *   onReset: () => void,
 *   onProfileFile: (file: File) => void,
 *   profileError: string|null,
 * }} opts
 */
export function renderSheetPicker({ fileName, sheets, onChange, onContinue, onReset, onProfileFile, profileError }) {
  const departments = sheets.filter((s) => s.isDepartment);
  const chosen = includedSheets(sheets);

  const rows = sheets.map((s, i) => {
    const id = `include-${i}`;
    return h('tr', { class: s.included ? 'included' : 'excluded', 'data-testid': 'sheet-row', dataset: { sheet: s.name } },
      h('td', { class: 'check' },
        h('input', {
          type: 'checkbox', id, checked: s.included,
          'aria-label': `Include sheet ${s.name}`,
          onchange: (e) => onChange(setIncluded(sheets, s.name, e.target.checked)),
        })),
      h('th', { scope: 'row' },
        h('label', { for: id }, s.name),
        s.hidden ? h('span', { class: 'badge badge-hidden', title: 'This sheet is hidden in Excel' }, 'Hidden') : null),
      h('td', {},
        s.isDepartment
          ? h('span', { class: 'badge badge-dept' }, 'Department')
          : s.looksLikeLog
            ? h('span', { class: 'badge badge-other', 'data-testid': 'not-dept-log' }, 'Not a department (has log columns)')
            : h('span', { class: 'badge badge-other' }, 'Not a department sheet')),
      h('td', { class: 'num' }, s.looksLikeLog ? `Row ${s.headerRow}` : '—'),
      h('td', { class: 'num' }, s.looksLikeLog ? String(s.dataRows) : String(s.nonBlankRows)),
      h('td', { class: 'title-cell' }, s.title || h('span', { class: 'muted' }, '(blank)')),
    );
  });

  const overrides = chosen.filter((s) => !s.isDepartment);

  if (!departments.some((s) => s.name === onlyChoice)) onlyChoice = departments[0]?.name ?? null;
  const onlySelect = h('select', {
    id: 'only-dept', 'data-testid': 'only-select', disabled: departments.length === 0,
    onchange: (e) => { onlyChoice = e.target.value; },
  }, departments.map((s) => h('option', { value: s.name, selected: s.name === onlyChoice }, s.name)));
  const onlyBtn = h('button', {
    type: 'button', id: 'only-dept-apply', class: 'secondary', disabled: departments.length === 0,
    onclick: () => onChange(selectOnly(sheets, onlySelect.value)),
  }, 'Only this department');

  return h('section', { class: 'card', 'aria-labelledby': 'sheets-heading' },
    h('div', { class: 'card-head' },
      h('h2', { id: 'sheets-heading', tabindex: '-1' }, '2. Choose sheets'),
      h('button', { type: 'button', class: 'link', onclick: onReset, 'data-testid': 'reset' }, 'Close this file'),
    ),
    h('p', { 'data-testid': 'file-summary' },
      'Opened ', h('strong', {}, fileName), `: ${sheets.length} sheet${sheets.length === 1 ? '' : 's'}, `,
      `${departments.length} department sheet${departments.length === 1 ? '' : 's'} found.`),
    h('p', { class: 'muted' },
      `Sheets named after a department (${DEPARTMENTS.map((d) => d.name).join(', ')}) are ticked for you. Every other sheet, such as instructions, templates or copies, is left out; tick one to include it anyway. Untick any department you don't need.`),

    profileControl(onProfileFile, profileError),

    h('div', { class: 'toolbar', role: 'group', 'aria-label': 'Quick selection' },
      h('button', { type: 'button', id: 'select-all-depts', class: 'secondary', onclick: () => onChange(selectAllDepartments(sheets)), disabled: departments.length === 0 }, 'Select all departments'),
      h('span', { class: 'toolbar-group' },
        h('label', { for: 'only-dept' }, 'Only my department:'), onlySelect, onlyBtn),
    ),

    departments.length === 0
      ? h('p', { class: 'warning', role: 'alert', 'data-testid': 'no-departments' },
        `No department sheets were found: no sheet is named after a department (${DEPARTMENTS.map((d) => d.name).join(', ')}). Check this is the attainment log, or tick the sheets to include.`)
      : null,

    h('div', { class: 'table-wrap' },
      h('table', { class: 'sheets', 'data-testid': 'sheet-table' },
        h('caption', { class: 'visually-hidden' }, 'Sheets in the workbook'),
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col' }, 'Include'),
          h('th', { scope: 'col' }, 'Sheet'),
          h('th', { scope: 'col' }, 'Type'),
          h('th', { scope: 'col' }, 'Header row'),
          h('th', { scope: 'col' }, 'Rows'),
          h('th', { scope: 'col' }, 'Title (row 1)'),
        )),
        h('tbody', {}, rows),
      )),
    h('p', { class: 'muted small' }, 'Rows: concern rows below the header row for sheets with the attainment-log columns; rows with any content for other sheets.'),

    overrides.length
      ? h('p', { class: 'warning', 'data-testid': 'override-warning' },
        overrides.map((s) => (s.looksLikeLog
          ? `${s.name} is not one of the departments, but it will be included as if it were one.`
          : `${s.name} doesn't look like an attainment log. You will be asked to choose the header row in the next step.`)).join(' '))
      : null,

    h('div', { class: 'actions' },
      h('span', { 'data-testid': 'selection-count', 'data-announce': '' }, `${chosen.length} of ${sheets.length} sheets included`),
      h('button', { type: 'button', class: 'primary', disabled: chosen.length === 0, onclick: onContinue, 'data-testid': 'continue' },
        chosen.length === 0 ? 'Choose at least one sheet' : `Continue with ${chosen.length} sheet${chosen.length === 1 ? '' : 's'}`),
    ),
  );
}

function profileControl(onProfileFile, error) {
  const input = h('input', {
    type: 'file', id: 'profile-input', accept: '.json,application/json', class: 'visually-hidden', 'data-testid': 'profile-input',
    onchange: () => {
      const file = input.files?.[0];
      input.value = '';
      if (file) onProfileFile(file);
    },
  });
  return h('div', { class: 'profile-box' },
    input,
    h('label', { for: 'profile-input', class: 'button-like secondary' }, 'Load settings profile…'),
    h('span', { class: 'muted small' }, 'Used this workbook before? Load your saved settings to choose sheets and header rows in one step.'),
    error ? h('p', { class: 'error', role: 'alert', 'data-testid': 'profile-error' }, error) : null,
  );
}
