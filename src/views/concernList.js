/**
 * Shared pieces for reading concerns across the dashboard, in the style of
 * the pupil profile: one colour per department, chips, the concern card, and
 * compact rows that open into that card.
 *
 * Text from the workbook is always set as text (see dom.js), never as HTML.
 */
import { h } from './dom.js';
import { formatDate } from '../ingest/values.js';
import { AWAITING_PT } from '../model/concerns.js';
import { waitBand, WAIT_BANDS } from '../dashboard/aggregate.js';
import { HIDDEN_NOTE } from '../dashboard/privacy.js';
import { pupilButton } from './concernTable.js';

const fmt = (n) => n.toLocaleString('en-GB');

// ---- Department colours -----------------------------------------------------------

export const DEPT_COLOURS = 8;

/** One colour per department for the whole file (sheet order), so it matches on every screen. */
export function makeDeptClass(departments) {
  return (d) => {
    const i = departments.indexOf(d);
    return `dept-c${(i < 0 ? DEPT_COLOURS - 1 : i) % DEPT_COLOURS}`;
  };
}

// ---- Chips ------------------------------------------------------------------------

/**
 * A rounded label, optionally with a count. With onClick it is a button:
 * `pressed` marks the value the dashboard is filtered to.
 */
export function chip(text, { count = null, cls = null, onClick = null, pressed = null, title = null, testid = null, data = {} } = {}) {
  const children = [
    h('span', { class: 'chip-text' }, text),
    count != null ? h('span', { class: 'chip-count', 'aria-label': `, ${count}` }, String(count)) : null,
  ];
  const className = ['chip', cls, onClick ? 'chip-button' : null, pressed ? 'pressed' : null].filter(Boolean).join(' ');
  if (!onClick) return h('span', { class: className, 'data-testid': testid }, children);
  return h('button', {
    type: 'button', class: className, title, 'data-testid': testid, 'aria-pressed': pressed == null ? null : String(pressed),
    ...Object.fromEntries(Object.entries(data).map(([k, v]) => [`data-${k}`, v])),
    onclick: (e) => { e.stopPropagation(); onClick(); },
  }, children);
}

export function chipList(items, testid) {
  return h('ul', { class: 'chip-list', 'data-testid': testid }, items.map((c) => h('li', {}, c)));
}

/** A department chip; with onFilter it filters the dashboard to the department. */
export function deptChip(d, { deptClass, onFilter = null, pressed = false, count = null, testid = null }) {
  return chip(d, {
    cls: deptClass(d), count, testid,
    onClick: onFilter ? () => onFilter(d) : null,
    pressed: onFilter ? pressed : null,
    title: onFilter ? (pressed ? 'Remove the department filter' : 'Filter the whole dashboard to this department') : null,
  });
}

/** A teacher's name; with onTeacher it opens the teacher's page. */
export function teacherLink(name, onTeacher) {
  if (!name) return h('span', { class: 'muted' }, 'Not given');
  if (!onTeacher) return name;
  return h('button', {
    type: 'button', class: 'link teacher-link', 'data-teacher': name, 'data-testid': 'teacher-link', title: 'See every concern from this teacher',
    onclick: (e) => { e.stopPropagation(); onTeacher(name); },
  }, name);
}

// ---- The concern card -------------------------------------------------------------

const field = (label, value, cls = '') => h('div', { class: `tl-field ${cls}`.trim() },
  h('span', { class: 'tl-field-label' }, label), h('span', { class: 'tl-field-value' }, value ?? 'Not given'));

const noteLine = (label, text, hideNotes) => (text ? h('div', { class: 'tl-line' }, h('span', { class: 'tl-note-label' }, label),
  hideNotes ? h('span', { class: 'muted' }, HIDDEN_NOTE) : h('span', { class: 'note-text' }, text)) : null);

/** Department, subject, level and teacher, labelled. */
export function concernFields(c, { onTeacher = null } = {}) {
  return h('div', { class: 'tl-fields' },
    field('Department', c.department, 'tl-dept'),
    field('Subject', c.subject),
    field('Level', c.level),
    field('Teacher', c.teacher ? teacherLink(c.teacher, onTeacher) : null, 'tl-teacher'));
}

/** The teacher's and PT's actions and notes side by side. */
export function concernActions(c, { hideNotes }) {
  return h('div', { class: 'tl-actions' },
    h('div', { class: 'tl-col' },
      h('div', { class: 'tl-col-head' }, 'Teacher'),
      h('div', { class: 'tl-line' }, h('span', { class: 'tl-note-label' }, 'Action'), c.teacherAction ?? 'Not given'),
      noteLine('Notes', c.teacherNotes, hideNotes)),
    h('div', { class: 'tl-col' },
      h('div', { class: 'tl-col-head' }, 'PT'),
      h('div', { class: 'tl-line' }, h('span', { class: 'tl-note-label' }, 'Action'),
        c.awaitingPt ? h('span', { class: 'badge badge-awaiting' }, AWAITING_PT) : c.ptAction),
      noteLine('Notes', c.ptNotes, hideNotes)));
}

export const concernSource = (c) => h('div', { class: 'tl-source' }, `${c.department} row ${c.excelRow}`);

// ---- Wait bands ---------------------------------------------------------------------

export function waitBadge(days) {
  const band = waitBand(days);
  const text = days == null ? 'No date' : `${fmt(days)} ${days === 1 ? 'day' : 'days'}`;
  const label = WAIT_BANDS.find((b) => b.id === band).label;
  return h('span', { class: `wait wait-${band}`, title: label }, h('span', { class: 'visually-hidden' }, `${label}: `), text);
}

// ---- Compact rows that open into the card ---------------------------------------------

/** Safe id fragment for a concern id such as "Health & Wellbeing!38". */
export const rowKey = (id) => id.replace(/[^A-Za-z0-9_-]/g, (ch) => `_${ch.charCodeAt(0)}`);

const COLUMNS = {
  waiting: { label: 'Waiting', sortKey: null, cell: (c) => waitBadge(c.daysWaiting) },
  date: { label: 'Date', sortKey: 'date', cell: (c) => (c.date ? formatDate(c.date) : h('span', { class: 'muted' }, 'No date')) },
  pupil: { label: 'Pupil', sortKey: 'surname', cell: (c, o) => pupilButton(c, o.mask, o.onPupil) },
  department: {
    label: 'Department', sortKey: 'department',
    cell: (c, o) => deptChip(c.department, { deptClass: o.deptClass, onFilter: o.onFilter ? (d) => o.onFilter('department', d) : null, pressed: o.filters?.department === c.department }),
  },
  subject: {
    label: 'Subject', sortKey: 'subject',
    cell: (c) => [h('span', { class: 'crow-main' }, c.subject ?? 'Not given'), c.level ? h('span', { class: 'crow-sub' }, c.level) : null],
  },
  teacher: { label: 'Teacher', sortKey: 'teacher', cell: (c, o) => teacherLink(c.teacher, o.onTeacher) },
  concern: {
    label: 'Concern', sortKey: 'concern',
    cell: (c, o, open) => [
      h('span', { class: 'crow-main' }, c.concern ?? 'Not given'),
      c.previousConcern === 'Yes' ? h('span', { class: 'badge badge-repeat' }, 'Previous concern') : null,
      // A one-line preview of the teacher's note; the whole note is in the card (and on paper).
      !open && !o.hideNotes && c.teacherNotes ? h('span', { class: 'crow-note', title: c.teacherNotes }, c.teacherNotes) : null,
    ],
  },
  teacherAction: { label: 'Teacher action', sortKey: 'teacherAction', cell: (c) => c.teacherAction ?? h('span', { class: 'muted' }, 'Not given') },
  ptAction: {
    label: 'PT action', sortKey: 'ptActionLabel',
    cell: (c) => (c.awaitingPt ? h('span', { class: 'badge badge-awaiting' }, AWAITING_PT) : c.ptAction),
  },
};

/**
 * Concern rows as a compact table: one line per concern, coloured by
 * department. Selecting a row (or its ▸ button) opens the full card below it,
 * with notes in full.
 *
 * @param {{ rows: object[], columns: string[], deptClass: (d: string) => string, expanded: Record<string, boolean>,
 *   onToggle: (ids: string[], open: boolean) => void, mask: boolean, hideNotes: boolean,
 *   onPupil, onTeacher?, onFilter?: (key: string, value: string) => void, filters?: object,
 *   sort?: { key: string, dir: string }, onSort?: (sort) => void, idPrefix: string, caption: string, rowTestid?: string,
 *   outside?: Set<string>, widths?: Record<string, string>, hideHead?: boolean }} o  `outside`: ids inside the filters; rows not in it are faded.
 */
export function concernList(o) {
  const cols = o.columns.map((k) => ({ key: k, ...COLUMNS[k] }));
  const head = cols.map((col) => {
    if (!o.onSort || !col.sortKey) return h('th', { scope: 'col', class: `col-${col.key}` }, col.label);
    const active = o.sort.key === col.sortKey;
    const next = active && o.sort.dir === 'asc' ? 'desc' : 'asc';
    return h('th', { scope: 'col', class: `col-${col.key}`, 'aria-sort': active ? (o.sort.dir === 'asc' ? 'ascending' : 'descending') : null },
      h('button', { type: 'button', id: `${o.idPrefix}-sort-${col.sortKey}`, class: 'sort', 'data-sort': col.sortKey, onclick: () => o.onSort({ key: col.sortKey, dir: next }) },
        col.label, h('span', { class: 'sort-mark', 'aria-hidden': 'true' }, active ? (o.sort.dir === 'asc' ? ' ▲' : ' ▼') : '')));
  });

  const body = o.rows.flatMap((c) => {
    const open = Boolean(o.expanded[c.id]);
    const key = `${o.idPrefix}-${rowKey(c.id)}`;
    const toggle = () => o.onToggle([c.id], !open);
    const row = h('tr', {
      class: `crow ${o.deptClass(c.department)}${open ? ' open' : ''}${o.outside && !o.outside.has(c.id) ? ' outside' : ''}`,
      'data-testid': o.rowTestid ?? 'concern-row', 'data-id': c.id,
      onclick: (e) => { if (!e.target.closest('button, a, input, select, summary')) toggle(); },
    },
    h('td', { class: 'col-toggle' },
      h('button', {
        type: 'button', id: `${key}-toggle`, class: 'row-toggle', 'aria-expanded': String(open), 'aria-controls': open ? `${key}-detail` : null,
        'data-testid': 'row-toggle', onclick: toggle,
      }, h('span', { 'aria-hidden': 'true' }, open ? '▾' : '▸'), h('span', { class: 'visually-hidden' }, open ? 'Hide details' : 'Show details and notes'))),
    cols.map((col) => h('td', { class: `col-${col.key}`, 'data-col': col.key }, col.cell(c, o, open))));
    if (!open) return [row];
    const detail = h('tr', { class: `crow-detail ${o.deptClass(c.department)}`, id: `${key}-detail`, 'data-testid': 'row-detail' },
      h('td', { colspan: String(cols.length + 1) },
        h('div', { class: 'crow-card' },
          concernFields(c, { onTeacher: o.onTeacher }),
          concernActions(c, { hideNotes: o.hideNotes }),
          concernSource(c))));
    return [row, detail];
  });

  // Fixed widths line up the columns of lists shown one under another (a group per department or pupil).
  const colgroup = o.widths
    ? h('colgroup', {}, h('col', { style: 'width: 2rem' }), cols.map((col) => h('col', { style: o.widths[col.key] ? `width: ${o.widths[col.key]}` : null })))
    : null;
  return h('div', { class: 'table-wrap' },
    h('table', { class: `data clist${o.widths ? ' fixed' : ''}` },
      h('caption', { class: 'visually-hidden' }, `${o.caption} Select a row to show its details and notes.${o.onSort ? ' Select a column heading to sort.' : ''}`),
      colgroup,
      h('thead', { class: o.hideHead ? 'visually-hidden-head' : null }, h('tr', {}, h('th', { scope: 'col', class: 'col-toggle' }, h('span', { class: 'visually-hidden' }, 'Details')), head)),
      h('tbody', {}, body)));
}

/** "Open all" / "Close all" for the rows on screen. */
export function expandAllButton(rows, expanded, onToggle, id) {
  if (!rows.length) return null;
  const allOpen = rows.every((c) => expanded[c.id]);
  return h('button', { type: 'button', id, class: 'link small', 'data-testid': id, onclick: () => onToggle(rows.map((c) => c.id), !allOpen) },
    allOpen ? 'Close all details' : 'Open all details');
}

/** A headline number; with onClick it takes you to the screen that lists them. */
export function tile(value, label, testid, onClick = null, hint = '') {
  const inner = [h('span', { class: 'tile-value' }, typeof value === 'number' ? fmt(value) : value), h('span', { class: 'tile-label' }, label),
    onClick && hint ? h('span', { class: 'tile-hint' }, hint) : null];
  return onClick
    ? h('button', { type: 'button', id: testid, class: 'tile tile-button', 'data-testid': testid, onclick: onClick }, inner)
    : h('div', { class: 'tile', 'data-testid': testid }, inner);
}
