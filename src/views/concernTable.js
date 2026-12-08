/**
 * The whole-sheet table: every concern row that passes the filters, with
 * both notes columns (PLAN.md, Stage 4 and Q5). Sortable, searchable,
 * shown a page at a time; long notes expand on click.
 */
import { h } from './dom.js';
import { formatDate } from '../ingest/values.js';
import { searchConcerns, sortRows } from '../dashboard/aggregate.js';
import { displayName, HIDDEN_NOTE } from '../dashboard/privacy.js';
import { memoLast } from '../dashboard/memo.js';

const search = memoLast((rows, q, includeNames, includeNotes) => searchConcerns(rows, q, { includeNames, includeNotes }));
const sort = memoLast(sortRows);

export const PAGE = 50;
const NOTE_PREVIEW = 80;

/** A notes cell: short notes in full; long ones clipped with a "more" button. */
export function noteCell(text, hidden) {
  if (hidden) return h('td', { class: 'note muted' }, text ? HIDDEN_NOTE : '');
  if (!text) return h('td', { class: 'note' });
  if (text.length <= NOTE_PREVIEW) return h('td', { class: 'note' }, text);
  const short = `${text.slice(0, NOTE_PREVIEW - 1).trimEnd()}…`;
  const span = h('span', { class: 'screen-only' }, short);
  const btn = h('button', { type: 'button', class: 'link small screen-only', 'aria-expanded': 'false' }, 'more');
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') === 'true';
    span.textContent = open ? short : text;
    btn.textContent = open ? 'more' : 'less';
    btn.setAttribute('aria-expanded', String(!open));
  });
  // A printout always has the whole note.
  return h('td', { class: 'note', 'data-testid': 'long-note' }, span, ' ', btn, h('span', { class: 'print-only', 'aria-hidden': 'true' }, text));
}

/** Button that opens a pupil's profile. */
export function pupilButton(c, mask, onPupil) {
  if (!c.candidateNumber) return h('span', { class: 'muted' }, 'No candidate number');
  return h('button', { type: 'button', class: 'link pupil-link', 'data-testid': 'pupil-link', 'data-cn': c.candidateNumber, onclick: () => onPupil(c.candidateNumber) },
    displayName(c, mask));
}

const COLUMNS = [
  { key: 'date', label: 'Date', cell: (c) => (c.date ? formatDate(c.date) : '') },
  { key: 'department', label: 'Department' },
  { key: 'surname', label: 'Pupil', pupil: true },
  { key: 'candidateNumber', label: 'Candidate number' },
  { key: 'subject', label: 'Subject' },
  { key: 'level', label: 'Level' },
  { key: 'teacher', label: 'Teacher' },
  { key: 'previousConcern', label: 'Previous concern' },
  { key: 'concern', label: 'Concern' },
  { key: 'teacherAction', label: 'Teacher action' },
  { key: 'teacherNotes', label: 'Teacher notes', note: true },
  { key: 'ptActionLabel', label: 'PT action', pt: true },
  { key: 'ptNotes', label: 'PT notes', note: true },
];

/**
 * @param {{ rows: object[], search: string, sort: { key: string, dir: 'asc'|'desc' }, limit: number,
 *   mask: boolean, hideNotes: boolean, onSearch, onSort, onMore, onPupil, onPrint?: () => void, testid?: string, idPrefix?: string }} o
 */
export function concernTable(o) {
  const found = search(o.rows, o.search, !o.mask, !o.hideNotes);
  const sorted = sort(found, o.sort.key, o.sort.dir);
  const shown = sorted.slice(0, o.limit);
  const id = o.idPrefix ?? 'concern';

  const head = COLUMNS.map((col) => {
    const active = o.sort.key === col.key;
    const next = active && o.sort.dir === 'asc' ? 'desc' : 'asc';
    return h('th', { scope: 'col', 'aria-sort': active ? (o.sort.dir === 'asc' ? 'ascending' : 'descending') : null },
      h('button', { type: 'button', id: `${id}-sort-${col.key}`, class: 'sort', 'data-sort': col.key, onclick: () => o.onSort({ key: col.key, dir: next }) },
        col.label, h('span', { class: 'sort-mark', 'aria-hidden': 'true' }, active ? (o.sort.dir === 'asc' ? ' ▲' : ' ▼') : '')));
  });

  const body = shown.map((c) => h('tr', { 'data-testid': 'concern-row', 'data-id': c.id },
    COLUMNS.map((col) => {
      if (col.note) return noteCell(c[col.key], o.hideNotes);
      if (col.pupil) return h('td', {}, pupilButton(c, o.mask, o.onPupil));
      if (col.pt) return h('td', {}, c.awaitingPt ? h('span', { class: 'badge badge-awaiting' }, c.ptActionLabel) : c.ptAction);
      return h('td', {}, col.cell ? col.cell(c) : (c[col.key] ?? ''));
    })));

  return h('div', { class: 'concern-table', 'data-testid': o.testid ?? 'concern-table' },
    h('div', { class: 'toolbar' },
      h('label', { for: `${id}-search` }, 'Search '),
      h('input', { type: 'search', id: `${id}-search`, value: o.search, 'data-testid': `${id}-search`,
        placeholder: o.mask ? 'Subject, teacher, action…' : 'Name, subject, teacher, notes…',
        oninput: (e) => o.onSearch(e.target.value) }),
      h('span', { class: 'muted', 'data-testid': `${id}-count`, 'data-announce': '' },
        found.length === o.rows.length ? `${found.length} rows` : `${found.length} of ${o.rows.length} rows match`),
      o.onPrint && found.length
        ? h('button', { type: 'button', id: `${id}-print`, class: 'secondary', 'data-testid': `${id}-print`, onclick: o.onPrint }, `Print ${found.length === 1 ? 'this row' : `these ${found.length} rows`}…`)
        : null,
    ),
    h('div', { class: 'table-wrap' },
      h('table', { class: 'data concerns' },
        h('caption', { class: 'visually-hidden' }, 'Concern rows. Select a column heading to sort.'),
        h('thead', {}, h('tr', {}, head)),
        h('tbody', {}, body))),
    sorted.length > shown.length
      ? h('p', {}, h('button', { type: 'button', id: `${id}-more`, 'data-focus-after': `${id}-search`, 'data-testid': `${id}-more`, onclick: () => o.onMore(o.limit + PAGE) },
        `Show ${Math.min(PAGE, sorted.length - shown.length)} more (${sorted.length - shown.length} not shown)`))
      : null,
  );
}
