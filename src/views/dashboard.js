/**
 * The dashboard (PLAN.md, Stage 4): global filters, privacy toggles and the
 * Overview, Pupils, Follow-up and Departments & subjects tabs, plus the
 * pupil profile that links one pupil's concerns across departments and the
 * teacher page that gathers one teacher's concerns by pupil.
 *
 * Reading the data works the same way everywhere: one colour per department,
 * chips for values, compact rows that open into the full concern card, and
 * anything with a value (a bar, a chip, a department, a teacher) can be
 * selected to filter the whole dashboard or to open that teacher or pupil.
 */
import { h } from './dom.js';
import { formatDate } from '../ingest/values.js';
import { AWAITING_PT } from '../model/concerns.js';
import {
  applyFilters, DATE_PRESETS, describeFilters, emptyFilters, FILTER_KEYS, FILTER_LABELS, filterOptions,
  hasFilters, matchingPreset, presetRange, PRIMARY_FILTERS,
} from '../dashboard/filters.js';
import {
  byFieldAndType, countBy, departmentGlance, followUpGroups, followUpRows, headline, PT_ACTION_ORDER, pupilRows, pupilTimeline,
  searchConcerns, sortPupils, sortRows, TEACHER_ACTION_ORDER, teacherSummary, waitBand, WAIT_BANDS,
} from '../dashboard/aggregate.js';
import { concernsAreFixedList, countThemes } from '../dashboard/themes.js';
import { displayName, sortName } from '../dashboard/privacy.js';
import { attachTooltip, barChart } from './charts.js';
import { PAGE } from './concernTable.js';
import {
  chip, chipList, concernActions, concernFields, concernList, concernSource, deptChip, expandAllButton, makeDeptClass, teacherLink,
} from './concernList.js';
import { memoLast } from '../dashboard/memo.js';

// Worked out again only when the rows or filters they depend on change (Stage 5).
const memo = {
  filtered: memoLast(applyFilters),
  options: memoLast(filterOptions),
  headline: memoLast(headline),
  glance: memoLast(departmentGlance),
  themes: memoLast(countThemes),
  fixedList: memoLast(concernsAreFixedList),
  pupils: memoLast(pupilRows),
  pupilSort: memoLast(sortPupils),
  followUp: memoLast(followUpRows),
  teacher: memoLast(teacherSummary),
  deptClass: memoLast(makeDeptClass),
  search: memoLast((rows, q, includeNames, includeNotes) => searchConcerns(rows, q, { includeNames, includeNotes })),
  sort: memoLast(sortRows),
  breakdowns: memoLast((rows) => ({
    subjects: byFieldAndType(rows, (c) => c.subject),
    levels: byFieldAndType(rows, (c) => c.level, { order: 'level' }),
    teachers: countBy(rows, (c) => c.teacher).map((r) => ({ key: r.key, total: r.count })),
    teacherAction: countBy(rows, (c) => c.teacherAction, { order: TEACHER_ACTION_ORDER }).map((r) => ({ key: r.key, total: r.count })),
    ptAction: countBy(rows, (c) => c.ptActionLabel, { order: PT_ACTION_ORDER }).map((r) => ({ key: r.key, total: r.count })),
  })),
};

export const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'pupils', label: 'Pupils' },
  { id: 'followup', label: 'Follow-up' },
  { id: 'departments', label: 'Departments & subjects' },
];

/** Dashboard view state (kept in memory with everything else). */
export const initialDashState = () => ({
  tab: 'overview', filters: emptyFilters(), mask: false, hideNotes: false, moreFilters: false,
  pupilSearch: '', pupilFilter: 'all', pupilLimit: 100, pupilSort: { key: 'concerns', dir: 'desc' },
  tableSearch: '', tableSort: { key: 'date', dir: 'desc' }, tableLimit: PAGE,
  followLimit: PAGE, followBand: '', followGroup: 'department', followOpen: {},
  profile: null, teacher: null, timelineGroup: 'date', expanded: {},
});

const fmt = (n) => n.toLocaleString('en-GB');
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const FOLLOW_GROUP_ROWS = 10;
const LIMITS = { tableLimit: PAGE, pupilLimit: 100, followLimit: PAGE, followOpen: {} };

/** A headline number; with onClick it takes you to the screen that lists them. */
function tile(value, label, testid, onClick = null, hint = '') {
  const inner = [h('span', { class: 'tile-value' }, fmt(value)), h('span', { class: 'tile-label' }, label),
    onClick && hint ? h('span', { class: 'tile-hint' }, hint) : null];
  return onClick
    ? h('button', { type: 'button', id: testid, class: 'tile tile-button', 'data-testid': testid, onclick: onClick }, inner)
    : h('div', { class: 'tile', 'data-testid': testid }, inner);
}

// ---- Filters -----------------------------------------------------------------

function filterBar({ model, dash, today, set }) {
  const f = dash.filters;
  const options = memo.options(model.concerns, f);
  const setFilters = (patch) => set({ filters: { ...f, ...patch }, ...LIMITS });
  const session = model.quality.session;
  const preset = matchingPreset(f, today, session);
  const moreKeys = FILTER_KEYS.filter((k) => !PRIMARY_FILTERS.includes(k));
  const moreActive = moreKeys.filter((k) => f[k]).length + (preset === 'custom' ? 1 : 0);

  const select = (key) => h('label', { class: 'filter' },
    h('span', {}, FILTER_LABELS[key]),
    h('select', { id: `filter-${key}`, 'data-testid': `filter-${key}`, class: f[key] ? 'active' : null, onchange: (e) => setFilters({ [key]: e.target.value }) },
      h('option', { value: '', selected: !f[key] }, 'All'),
      options[key].map((o) => h('option', { value: o.value, selected: f[key] === o.value }, `${o.value} (${fmt(o.count)})`))));

  return h('section', { class: 'filters', 'aria-label': 'Filters', 'data-testid': 'filters' },
    h('div', { class: 'filter-row' },
      h('label', { class: 'filter' },
        h('span', {}, 'Dates'),
        h('select', { id: 'filter-preset', 'data-testid': 'filter-preset', class: preset !== 'all' ? 'active' : null, onchange: (e) => setFilters(presetRange(e.target.value, today, session)) },
          DATE_PRESETS.map((p) => h('option', { value: p.id, selected: preset === p.id }, p.label)),
          preset === 'custom' ? h('option', { value: 'custom', selected: true, disabled: true }, 'Custom range') : null)),
      PRIMARY_FILTERS.map(select),
      h('button', {
        type: 'button', id: 'more-filters', class: 'secondary more-filters', 'data-testid': 'more-filters',
        'aria-expanded': String(dash.moreFilters), 'aria-controls': 'more-filters-panel', onclick: () => set({ moreFilters: !dash.moreFilters }),
      }, dash.moreFilters ? 'Fewer filters' : 'More filters', moreActive ? h('span', { class: 'count-pill' }, h('span', { class: 'visually-hidden' }, ', active: '), String(moreActive)) : null),
      h('button', { type: 'button', id: 'clear-filters', class: 'link clear-filters', 'data-testid': 'clear-filters', 'data-focus-after': 'filter-preset', disabled: !hasFilters(f), onclick: () => setFilters(emptyFilters()) }, 'Clear filters')),
    dash.moreFilters
      ? h('div', { class: 'filter-row more', id: 'more-filters-panel', 'data-testid': 'more-filters-panel' },
        h('label', { class: 'filter' }, h('span', {}, 'From'),
          h('input', { type: 'date', id: 'filter-from', 'data-testid': 'filter-from', value: f.from, onchange: (e) => setFilters({ from: e.target.value }) })),
        h('label', { class: 'filter' }, h('span', {}, 'To'),
          h('input', { type: 'date', id: 'filter-to', 'data-testid': 'filter-to', value: f.to, onchange: (e) => setFilters({ to: e.target.value }) })),
        moreKeys.map(select))
      : null,
  );
}

/** "Showing 40 of 300 concerns", then each active filter as a chip that removes it. */
function filterStatus({ model, dash, today, set, rows }) {
  const f = dash.filters;
  const desc = describeFilters(f);
  const remove = (patch, focus) => ({ type: 'button', class: 'chip chip-button filter-chip', 'data-focus-after': focus, onclick: () => set({ filters: { ...f, ...patch }, ...LIMITS }) });
  const chips = [];
  if (f.from || f.to) {
    const preset = DATE_PRESETS.find((p) => p.id === matchingPreset(f, today, model.quality.session));
    const iso = (s) => (s ? formatDate(new Date(`${s}T00:00:00Z`)) : '');
    const text = preset ? preset.label : `${iso(f.from) || 'start'} to ${iso(f.to) || 'end'}`;
    chips.push(h('button', { ...remove({ from: '', to: '' }, 'filter-preset'), id: 'remove-dates', 'aria-label': `Remove filter Dates: ${text}` },
      h('span', { class: 'chip-key' }, 'Dates: '), text, h('span', { class: 'chip-x', 'aria-hidden': 'true' }, '×')));
  }
  for (const k of FILTER_KEYS.filter((key) => f[key])) {
    chips.push(h('button', {
      ...remove({ [k]: '' }, 'filter-preset'), id: `remove-${k}`, 'data-testid': `remove-${k}`, 'aria-label': `Remove filter ${FILTER_LABELS[k]}: ${f[k]}`,
      ...(k === 'department' ? { class: `chip chip-button filter-chip ${memo.deptClass(model.departments)(f[k])}` } : {}),
    }, h('span', { class: 'chip-key' }, `${FILTER_LABELS[k]}: `), f[k], h('span', { class: 'chip-x', 'aria-hidden': 'true' }, '×')));
  }
  return h('div', { class: 'filter-status-row' },
    h('p', { class: 'filter-status', 'data-announce': '', 'data-testid': 'filter-status' },
      desc ? [`Showing ${fmt(rows.length)} of ${plural(model.concerns.length, 'concern')}.`, h('span', { class: 'visually-hidden' }, ` ${desc}.`)]
        : `Showing all ${plural(model.concerns.length, 'concern')}.`),
    chips.length ? h('div', { class: 'filter-chips', role: 'group', 'aria-label': 'Active filters', 'data-testid': 'filter-chips' }, chips) : null);
}

function privacyBar({ dash, set }) {
  const toggle = (key, label, hint) => h('label', { class: 'toggle', title: hint },
    h('input', { type: 'checkbox', id: `toggle-${key}`, 'data-testid': `toggle-${key}`, checked: dash[key], onchange: (e) => set({ [key]: e.target.checked }) }),
    label);
  return h('div', { class: 'privacy-toggles', role: 'group', 'aria-label': 'Screen-sharing options' },
    toggle('mask', 'Mask names', 'Show initials instead of names (for screen sharing or projecting)'),
    toggle('hideNotes', 'Hide notes', 'Hide teacher and PT notes (for screen sharing or projecting)'));
}

// ---- Overview ------------------------------------------------------------------

/** Departments at a glance: a table, so each department's numbers sit side by side. */
function glanceTable({ rows, dash, set, today, filterBy, deptClass }) {
  const list = memo.glance(rows, today);
  const max = Math.max(1, ...list.map((r) => r.concerns));
  const toFollowUp = (department) => set({ tab: 'followup', filters: { ...dash.filters, department }, followBand: '', ...LIMITS });
  return h('section', { class: 'chart glance', 'data-testid': 'dept-glance', 'aria-labelledby': 'glance-heading' },
    h('h3', { id: 'glance-heading', class: 'chart-title' }, 'Departments at a glance'),
    list.length ? [
      h('div', { class: 'table-wrap' },
        h('table', { class: 'data glance-table' },
          h('caption', { class: 'visually-hidden' }, 'Concerns, pupils and concerns awaiting PT action for each department'),
          h('thead', {}, h('tr', {},
            h('th', { scope: 'col' }, 'Department'), h('th', { scope: 'col', class: 'glance-bar-col' }, 'Concerns'),
            h('th', { scope: 'col', class: 'num' }, 'Pupils'), h('th', { scope: 'col', class: 'num' }, 'Awaiting PT action'),
            h('th', { scope: 'col', class: 'num' }, 'Oldest waiting'))),
          h('tbody', {}, list.map((r, i) => {
            const bar = h('span', { class: 'bar', 'aria-hidden': 'true' });
            bar.style.width = `${(r.concerns / max) * 100}%`;
            return h('tr', { 'data-testid': 'glance-row', class: deptClass(r.department) },
              h('th', { scope: 'row' }, deptChip(r.department, { deptClass, onFilter: (d) => filterBy('department', d), pressed: dash.filters.department === r.department })),
              h('td', { class: 'glance-bar-col' }, h('span', { class: 'glance-bar' }, h('span', { class: 'bar-track' }, bar), h('span', { class: 'bar-value' }, fmt(r.concerns)))),
              h('td', { class: 'num' }, fmt(r.pupils)),
              h('td', { class: 'num' }, r.awaiting
                ? h('button', {
                  type: 'button', id: `glance-awaiting-${i}`, class: 'badge badge-awaiting badge-button', title: 'See these in Follow-up',
                  'aria-label': `${fmt(r.awaiting)} awaiting PT action in ${r.department}: see them in Follow-up`, onclick: () => toFollowUp(r.department),
                }, fmt(r.awaiting))
                : '0'),
              h('td', { class: 'num' }, r.oldestWaitingDays == null ? '' : h('span', { class: `wait-text wait-${waitBand(r.oldestWaitingDays)}` }, plural(r.oldestWaitingDays, 'day'))));
          })))),
      h('p', { class: 'muted small' }, 'Select a department to filter the whole dashboard to it (select it again to remove the filter), or a number awaiting PT action to see those concerns.'),
    ] : h('p', { class: 'muted chart-empty' }, 'No concerns match the filters.'));
}

function overview(ctx) {
  const { rows, set, dash, filterBy } = ctx;
  const head = memo.headline(rows);
  const go = (patch) => set({ ...patch, ...LIMITS });
  return [
    h('div', { class: 'tiles', 'data-testid': 'overview-tiles' },
      tile(head.concerns, 'concerns', 'ov-concerns', () => go({ tab: 'departments' }), 'See every concern →'),
      tile(head.pupils, 'pupils', 'ov-pupils', () => go({ tab: 'pupils', pupilFilter: 'all' }), 'See the pupils →'),
      tile(head.multiDepartmentPupils, 'pupils with concerns in more than one department', 'ov-multi', () => go({ tab: 'pupils', pupilFilter: 'multi' }), 'See these pupils →'),
      tile(head.awaitingPt, 'concerns awaiting PT action', 'ov-awaiting', () => go({ tab: 'followup', followBand: '' }), 'Go to Follow-up →')),
    h('div', { class: 'chart-grid overview-grid' },
      glanceTable(ctx),
      h('div', {},
        barChart({
          title: 'Concern themes', testid: 'chart-themes', rows: memo.themes(rows), focusAfter: 'filter-preset',
          onSelect: (t) => filterBy('theme', t), selected: dash.filters.theme || null,
          selectHint: 'Select a theme to filter the whole dashboard to it.',
        }),
        h('p', { class: 'muted small theme-note', 'data-testid': 'theme-note' },
          `Themes are found from words in the Attainment Concern column (for example “attend”, “behav”, “results”, “homework”). A concern can mention more than one theme, so the bars can add up to more than ${plural(head.concerns, 'concern')}.`))),
  ];
}

// ---- Departments & subjects ----------------------------------------------------------

function departments(ctx) {
  const { model, rows, dash, set, filterBy, onTeacher, onPrint } = ctx;
  const b = memo.breakdowns(rows);
  const f = dash.filters;
  // Split by concern type only when the column uses the fixed list; typed-in text would all be "Other".
  const byType = memo.fixedList(model.concerns);
  const pick = (key, hint) => ({ onSelect: (v) => filterBy(key, v), selected: f[key] || null, selectHint: hint, focusAfter: 'filter-preset' });
  return [
    h('div', { class: 'chart-grid' },
      barChart({ title: byType ? 'Concerns by subject and type' : 'Concerns by subject', testid: 'chart-subjects', stacked: byType, rows: b.subjects, ...pick('subject', 'Select a subject to filter the whole dashboard to it.') }),
      barChart({ title: byType ? 'Concerns by level and type' : 'Concerns by level', testid: 'chart-levels', stacked: byType, rows: b.levels, ...pick('level', 'Select a level to filter the whole dashboard to it.') }),
      barChart({ title: 'Concerns by teacher', testid: 'chart-teachers', rows: b.teachers, onSelect: onTeacher, selected: null, selectHint: 'Select a teacher to see their concerns, pupil by pupil.' }),
      barChart({ title: 'Teacher action', testid: 'chart-teacher-action', rows: b.teacherAction, ...pick('teacherAction', 'Select an action to filter the whole dashboard to it.') }),
      barChart({ title: 'PT action', testid: 'chart-pt-action', rows: b.ptAction, ...pick('ptActionLabel', 'Select an action to filter the whole dashboard to it.') }),
    ),
    h('h3', { class: 'section-head' }, 'All concern rows'),
    allRows(ctx, () => onPrint('table')),
  ];
}

/** Every concern that passes the filters, as compact rows: search, sort, open for notes, print. */
function allRows(ctx, onPrint) {
  const { rows, dash, set } = ctx;
  const found = memo.search(rows, dash.tableSearch, !dash.mask, !dash.hideNotes);
  const sorted = memo.sort(found, dash.tableSort.key, dash.tableSort.dir);
  const shown = sorted.slice(0, dash.tableLimit);
  return h('div', { class: 'concern-table', 'data-testid': 'all-rows' },
    h('div', { class: 'toolbar' },
      h('label', { for: 'rows-search' }, 'Search '),
      h('input', { type: 'search', id: 'rows-search', value: dash.tableSearch, 'data-testid': 'rows-search',
        placeholder: dash.mask ? 'Subject, teacher, action…' : 'Name, subject, teacher, notes…',
        oninput: (e) => set({ tableSearch: e.target.value, tableLimit: PAGE }) }),
      h('span', { class: 'muted', 'data-testid': 'rows-count', 'data-announce': '' },
        found.length === rows.length ? `${found.length} rows` : `${found.length} of ${rows.length} rows match`),
      expandAllButton(shown, dash.expanded, ctx.onToggle, 'rows-expand-all'),
      found.length
        ? h('button', { type: 'button', id: 'rows-print', class: 'secondary', 'data-testid': 'rows-print', onclick: onPrint }, `Print ${found.length === 1 ? 'this row' : `these ${found.length} rows`}…`)
        : null),
    shown.length ? concernList({
      ...listOpts(ctx), rows: shown, idPrefix: 'rows', caption: 'Concern rows.',
      columns: ['date', 'pupil', 'department', 'subject', 'teacher', 'concern', 'teacherAction', 'ptAction'],
      sort: dash.tableSort, onSort: (tableSort) => set({ tableSort }),
    }) : h('p', { class: 'muted' }, 'No rows match.'),
    sorted.length > shown.length
      ? h('p', {}, h('button', { type: 'button', id: 'rows-more', 'data-focus-after': 'rows-search', 'data-testid': 'rows-more', onclick: () => set({ tableLimit: dash.tableLimit + PAGE }) },
        `Show ${Math.min(PAGE, sorted.length - shown.length)} more (${sorted.length - shown.length} not shown)`))
      : null);
}

/** What every compact list on the dashboard shares. */
const listOpts = (ctx) => ({
  deptClass: ctx.deptClass, expanded: ctx.dash.expanded, onToggle: ctx.onToggle, mask: ctx.dash.mask, hideNotes: ctx.dash.hideNotes,
  onPupil: ctx.onPupil, onTeacher: ctx.onTeacher, onFilter: ctx.filterBy, filters: ctx.dash.filters,
});

// ---- Pupils -------------------------------------------------------------------------

const PUPIL_FILTERS = [
  { id: 'all', label: 'All pupils' },
  { id: 'multi', label: 'More than one department' },
  { id: 'three', label: 'Three or more departments' },
  { id: 'repeat', label: 'Repeat concerns' },
  { id: 'awaiting', label: 'Awaiting PT action' },
];

const PUPIL_COLUMNS = [
  { key: 'name', label: 'Pupil', first: 'asc' },
  { key: 'concerns', label: 'Concerns', num: true, first: 'desc' },
  { key: 'departments', label: 'Departments', first: 'desc' },
  { key: null, label: 'Subjects' },
  { key: 'awaiting', label: 'Awaiting PT', num: true, first: 'desc' },
  { key: 'latest', label: 'Latest concern', first: 'desc' },
];

function pupils(ctx) {
  const { rows, dash, set, onPupil, filterBy, deptClass } = ctx;
  const all = memo.pupils(rows);
  const q = dash.pupilSearch.trim().toLowerCase();
  const filtered = all.filter((p) => {
    if (dash.pupilFilter === 'multi' && p.departments.length < 2) return false;
    if (dash.pupilFilter === 'three' && !p.threePlus) return false;
    if (dash.pupilFilter === 'repeat' && !p.repeat) return false;
    if (dash.pupilFilter === 'awaiting' && !p.awaitingPt) return false;
    if (!q) return true;
    if (p.candidateNumber.includes(q)) return true;
    return !dash.mask && p.names.some((n) => `${n.knownAs ?? ''} ${n.surname ?? ''}`.toLowerCase().includes(q));
  });
  const list = memo.pupilSort(filtered, dash.pupilSort.key, dash.pupilSort.dir);
  const shown = list.slice(0, dash.pupilLimit);

  const head = PUPIL_COLUMNS.map((col) => {
    if (!col.key) return h('th', { scope: 'col' }, col.label);
    const active = dash.pupilSort.key === col.key;
    const next = active ? (dash.pupilSort.dir === 'asc' ? 'desc' : 'asc') : col.first;
    return h('th', { scope: 'col', class: col.num ? 'num' : null, 'aria-sort': active ? (dash.pupilSort.dir === 'asc' ? 'ascending' : 'descending') : null },
      h('button', { type: 'button', id: `pupil-sort-${col.key}`, class: 'sort', 'data-sort': col.key, onclick: () => set({ pupilSort: { key: col.key, dir: next } }) },
        col.label, h('span', { class: 'sort-mark', 'aria-hidden': 'true' }, active ? (dash.pupilSort.dir === 'asc' ? ' ▲' : ' ▼') : '')));
  });

  return [
    h('div', { class: 'toolbar' },
      h('label', { for: 'pupil-search' }, 'Search '),
      h('input', { type: 'search', id: 'pupil-search', 'data-testid': 'pupil-search', value: dash.pupilSearch,
        placeholder: dash.mask ? 'Candidate number' : 'Name or candidate number',
        oninput: (e) => set({ pupilSearch: e.target.value, pupilLimit: 100 }) }),
      h('label', { for: 'pupil-filter' }, 'Show '),
      h('select', { id: 'pupil-filter', 'data-testid': 'pupil-filter', onchange: (e) => set({ pupilFilter: e.target.value, pupilLimit: 100 }) },
        PUPIL_FILTERS.map((o) => h('option', { value: o.id, selected: dash.pupilFilter === o.id }, o.label))),
      h('span', { class: 'muted', 'data-announce': '', 'data-testid': 'pupil-count' },
        list.length === all.length ? plural(all.length, 'pupil') : `${fmt(list.length)} of ${plural(all.length, 'pupil')}`),
    ),
    list.length ? h('div', { class: 'table-wrap' },
      h('table', { class: 'data pupils', 'data-testid': 'pupil-table' },
        h('caption', { class: 'visually-hidden' }, 'Pupils with concerns. Select a column heading to sort, or a pupil to open their profile.'),
        h('thead', {}, h('tr', {}, head)),
        h('tbody', {}, shown.map((p) => h('tr', { 'data-testid': 'pupil-row', class: p.threePlus ? 'highlight' : null },
          h('td', { 'data-col': 'name' },
            h('button', { type: 'button', class: 'link pupil-link', 'data-testid': 'pupil-link', 'data-cn': p.candidateNumber, onclick: () => onPupil(p.candidateNumber) }, sortName(p, dash.mask)),
            h('span', { class: 'pupil-meta' },
              h('span', { class: 'mono' }, p.candidateNumber),
              p.threePlus ? h('span', { class: 'badge badge-flag' }, '3+ departments') : null,
              p.repeat ? h('span', { class: 'badge badge-repeat' }, 'Repeat') : null)),
          h('td', { class: 'num', 'data-col': 'concerns' }, h('span', { class: 'count-strong' }, fmt(p.concernCount))),
          h('td', { 'data-col': 'departments' }, h('span', { class: 'chip-row' },
            p.departments.map((d) => deptChip(d, { deptClass, count: p.concernsByDepartment[d], onFilter: (v) => filterBy('department', v), pressed: dash.filters.department === d })))),
          h('td', { 'data-col': 'subjects', class: 'small' }, p.subjects.join(', ')),
          h('td', { class: 'num', 'data-col': 'awaiting' }, p.awaitingPt ? h('span', { class: 'badge badge-awaiting' }, fmt(p.awaitingPt)) : ''),
          h('td', { 'data-col': 'latest' }, p.lastDate ? formatDate(p.lastDate) : '')))))) : h('p', { class: 'muted' }, 'No pupils match.'),
    list.length > shown.length
      ? h('p', {}, h('button', { type: 'button', id: 'pupil-more', 'data-focus-after': 'pupil-search', 'data-testid': 'pupil-more', onclick: () => set({ pupilLimit: dash.pupilLimit + 100 }) },
        `Show more (${fmt(list.length - shown.length)} not shown)`))
      : null,
  ];
}

// ---- Follow-up -----------------------------------------------------------------------

const FOLLOW_COLUMNS = ['waiting', 'date', 'pupil', 'subject', 'teacher', 'concern', 'teacherAction'];
const FOLLOW_WIDTHS = { waiting: '6.5rem', date: '6.5rem', pupil: '11rem', subject: '10rem', teacher: '8rem', teacherAction: '12rem' };
const TEACHER_WIDTHS = { date: '7rem', subject: '11rem', teacherAction: '14rem', ptAction: '11rem' };

function followUp(ctx) {
  const { rows, dash, set, today, deptClass, filterBy } = ctx;
  const all = memo.followUp(rows, today);
  const counts = Object.fromEntries(WAIT_BANDS.map((b) => [b.id, 0]));
  for (const c of all) counts[waitBand(c.daysWaiting)]++;
  const band = WAIT_BANDS.find((b) => b.id === dash.followBand);
  const list = band ? all.filter((c) => waitBand(c.daysWaiting) === band.id) : all;
  const grouped = dash.followGroup !== 'none';

  const bands = h('div', { class: 'bands', role: 'group', 'aria-label': 'How long concerns have waited', 'data-testid': 'wait-bands' },
    WAIT_BANDS.filter((b) => b.id !== 'nodate' || counts.nodate).map((b) => h('button', {
      type: 'button', id: `band-${b.id}`, class: `band band-${b.id}${dash.followBand === b.id ? ' selected' : ''}`, 'data-testid': `band-${b.id}`,
      'aria-pressed': String(dash.followBand === b.id), onclick: () => set({ followBand: dash.followBand === b.id ? '' : b.id, followLimit: PAGE, followOpen: {} }),
    }, h('span', { class: 'band-value' }, fmt(counts[b.id])), h('span', { class: 'band-label' }, b.id === 'nodate' ? 'no date' : `waiting ${b.label.toLowerCase()}`))));

  let body;
  if (!list.length) body = null;
  else if (grouped) {
    body = h('div', { class: 'fu-groups' }, followUpGroups(list).map((g, i) => {
      const open = dash.followOpen[g.department];
      const shown = open ? g.rows : g.rows.slice(0, FOLLOW_GROUP_ROWS);
      return h('section', { class: `fu-group ${deptClass(g.department)}`, 'data-testid': 'followup-group', 'aria-labelledby': `fu-head-${i}` },
        h('div', { class: 'fu-head' },
          h('h3', { id: `fu-head-${i}`, class: 'fu-name' }, g.department),
          h('span', { class: 'fu-count' }, `${plural(g.rows.length, 'concern')} awaiting`),
          g.oldestDays != null ? h('span', { class: `wait-text wait-${waitBand(g.oldestDays)}` }, `oldest ${plural(g.oldestDays, 'day')}`) : null,
          h('span', { class: 'fu-bands' }, WAIT_BANDS.filter((b) => g.bands[b.id]).map((b) => h('span', { class: `wait wait-${b.id}` }, `${g.bands[b.id]} · ${b.short}`))),
          h('span', { class: 'fu-actions' },
            dash.filters.department === g.department ? null
              : h('button', { type: 'button', id: `fu-filter-${i}`, class: 'link small', 'data-focus-after': 'tab-followup', onclick: () => filterBy('department', g.department) }, `Only ${g.department}`))),
        concernList({ ...listOpts(ctx), onFilter: null, rows: shown, idPrefix: `fu${i}`, caption: `Concerns awaiting PT action in ${g.department}, longest waiting first.`, columns: FOLLOW_COLUMNS, rowTestid: 'followup-row', widths: FOLLOW_WIDTHS }),
        g.rows.length > FOLLOW_GROUP_ROWS
          ? h('p', { class: 'fu-more' }, h('button', {
            type: 'button', id: `fu-more-${i}`, class: 'link', 'data-testid': 'followup-group-more',
            onclick: () => set({ followOpen: { ...dash.followOpen, [g.department]: !open } }),
          }, open ? `Show the first ${FOLLOW_GROUP_ROWS} only` : `Show all ${fmt(g.rows.length)} in ${g.department}`))
          : null);
    }));
  } else {
    const shown = list.slice(0, dash.followLimit);
    body = [
      concernList({ ...listOpts(ctx), rows: shown, idPrefix: 'fu', caption: 'Concerns awaiting PT action, oldest first.', columns: ['waiting', 'date', 'department', 'pupil', 'subject', 'teacher', 'concern', 'teacherAction'], rowTestid: 'followup-row' }),
      list.length > shown.length
        ? h('p', {}, h('button', { type: 'button', id: 'followup-more', 'data-focus-after': 'tab-followup', 'data-testid': 'followup-more', onclick: () => set({ followLimit: dash.followLimit + PAGE }) },
          `Show ${Math.min(PAGE, list.length - shown.length)} more (${fmt(list.length - shown.length)} not shown)`))
        : null,
    ];
  }

  return [
    h('p', { 'data-testid': 'followup-summary', 'data-announce': '' },
      all.length ? `${plural(all.length, 'concern')} ${all.length === 1 ? 'has' : 'have'} no PT action yet.${band ? ` Showing the ${fmt(list.length)} waiting ${band.label.toLowerCase()}.` : ''}` : 'Every concern has a PT action.'),
    all.length ? bands : null,
    all.length ? h('div', { class: 'toolbar' },
      h('label', { for: 'followup-group' }, 'Group by '),
      h('select', { id: 'followup-group', 'data-testid': 'followup-group-by', onchange: (e) => set({ followGroup: e.target.value, followLimit: PAGE }) },
        h('option', { value: 'department', selected: grouped }, 'Department (longest wait first)'),
        h('option', { value: 'none', selected: !grouped }, 'None (oldest first)')),
      h('span', { class: 'muted small' }, 'Select a row to see its notes.')) : null,
    body,
  ];
}

// ---- Pupil profile ---------------------------------------------------------------

export function profileView({ model, dash, set, filtered, onPrint = null, onTeacher = null }) {
  const p = model.pupils.get(dash.profile);
  const back = h('button', { type: 'button', class: 'link', 'data-testid': 'profile-back', onclick: () => set({ profile: null }) }, '← Back');
  const print = onPrint ? h('button', { type: 'button', id: 'print-profile', class: 'secondary screen-only', 'data-testid': 'print-profile', onclick: () => onPrint('profile') }, 'Print profile…') : null;
  if (!p) return h('section', { class: 'card' }, back, h('p', {}, 'This pupil is not in the loaded data.'));
  const timeline = pupilTimeline(model.concerns, p.candidateNumber);
  const inFilter = new Set(filtered.map((c) => c.id));
  const hiddenByFilters = timeline.filter((c) => !inFilter.has(c.id)).length;
  // One colour per department for the whole file: the same here as on every other screen.
  const deptClass = memo.deptClass(model.departments);
  const group = TIMELINE_GROUPS.some((g) => g.id === dash.timelineGroup) ? dash.timelineGroup : 'date';
  const counted = (f) => countBy(timeline, f).map((r) => ({ key: r.key, count: r.count }));

  const onkeydown = (e) => { if (e.key === 'Escape') set({ profile: null }); };
  return h('section', { class: 'card profile', 'data-testid': 'profile', 'aria-labelledby': 'profile-heading', onkeydown },
    h('div', { class: 'card-head' },
      h('h2', { id: 'profile-heading', tabindex: '-1', 'data-testid': 'profile-name' }, displayName(p, dash.mask)),
      h('div', { class: 'card-actions' }, print, back)),
    h('p', { class: 'muted' }, `Candidate number ${p.candidateNumber}`),
    !dash.mask && p.names.length > 1
      ? h('p', { class: 'warning', 'data-testid': 'profile-names' }, `This candidate number has more than one name in the workbook: ${p.names.map((n) => [n.knownAs, n.surname].filter(Boolean).join(' ')).join('; ')}.`)
      : null,
    h('div', { class: 'tiles' },
      tile(p.concernCount, 'concerns', 'pf-concerns'),
      tile(p.departments.length, p.departments.length === 1 ? 'department' : 'departments', 'pf-departments'),
      tile(p.awaitingPt, 'awaiting PT action', 'pf-awaiting')),
    h('dl', { class: 'facts' },
      h('div', { class: 'fact' }, h('dt', {}, 'Departments'),
        h('dd', {}, chipList(p.departments.map((d) => chip(d, { cls: deptClass(d), count: p.concernsByDepartment[d] })), 'pf-dept-list'))),
      h('div', { class: 'fact' }, h('dt', {}, 'Subjects'), h('dd', {}, chipList(counted((c) => c.subject).map((r) => chip(r.key, { count: r.count })), 'pf-subjects'))),
      h('div', { class: 'fact' }, h('dt', {}, 'Teachers'), h('dd', {}, chipList(counted((c) => c.teacher).map((r) => chip(r.key, {
        count: r.count, onClick: onTeacher && r.key !== 'Not given' ? () => onTeacher(r.key) : null, title: 'See every concern from this teacher', data: { teacher: r.key },
      })), 'pf-teachers'))),
      h('div', { class: 'fact' }, h('dt', {}, 'Concern themes'),
        h('dd', {}, chipList(countThemes(timeline).map((t) => chip(t.key, { count: t.total })), 'pf-themes'))),
      p.firstDate ? h('div', { class: 'fact' }, h('dt', {}, 'Dates'), h('dd', { class: 'fact-text' }, `${formatDate(p.firstDate)} to ${formatDate(p.lastDate)}`)) : null),
    hiddenByFilters ? h('p', { class: 'muted small' }, `Shows every concern for this pupil. ${plural(hiddenByFilters, 'of them is', 'of them are')} outside the current filters.`) : null,
    h('div', { class: 'timeline-head' },
      h('h3', {}, 'Timeline'),
      h('div', { class: 'toolbar-group screen-only' },
        h('label', { for: 'tl-group' }, 'Group by '),
        h('select', { id: 'tl-group', 'data-testid': 'tl-group', onchange: (e) => set({ timelineGroup: e.target.value }) },
          TIMELINE_GROUPS.map((g) => h('option', { value: g.id, selected: group === g.id }, g.label))))),
    timelineView(timeline, group, { inFilter, deptClass, hideNotes: dash.hideNotes, onTeacher }));
}

const TIMELINE_GROUPS = [
  { id: 'date', label: 'Date (one timeline)' },
  { id: 'teacher', label: 'Teacher' },
  { id: 'subject', label: 'Subject' },
  { id: 'department', label: 'Department' },
];

/** The pupil's concerns as cards: one timeline by date, or one short timeline per teacher, subject or department. */
function timelineView(timeline, group, opts) {
  const list = (items) => h('ol', { class: 'timeline' }, items.map((c) => timelineCard(c, opts)));
  if (group === 'date') return h('div', { 'data-testid': 'timeline' }, list(timeline));
  const groups = new Map();
  for (const c of timeline) {
    const key = c[group] ?? `No ${group} given`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  const sorted = [...groups].sort((a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0])));
  return h('div', { 'data-testid': 'timeline', class: 'tl-groups' }, sorted.map(([key, items]) => {
    // What the concerns in this group have in common, so the heading says e.g. which department a teacher is in.
    const context = ['department', 'subject', 'level'].filter((f) => f !== group)
      .map((f) => [...new Set(items.map((c) => c[f]).filter(Boolean))].join(', ')).filter(Boolean).join(' · ');
    return h('section', { class: 'tl-group', 'data-testid': 'timeline-group' },
      h('h4', { class: 'tl-group-head' },
        h('span', { class: 'tl-group-name' }, key),
        h('span', { class: 'tl-group-count' }, plural(items.length, 'concern')),
        context ? h('span', { class: 'tl-group-context' }, context) : null),
      list(items));
  }));
}

function timelineCard(c, { inFilter, deptClass, hideNotes, onTeacher }) {
  return h('li', { class: `tl-item ${deptClass(c.department)}${inFilter.has(c.id) ? '' : ' outside'}`, 'data-testid': 'timeline-item' },
    h('div', { class: 'tl-card' },
      h('div', { class: 'tl-top' },
        h('span', { class: 'tl-date' }, c.date ? formatDate(c.date) : 'No date'),
        h('strong', { class: 'tl-concern' }, c.concern ?? 'Concern not given'),
        c.previousConcern === 'Yes' ? h('span', { class: 'badge badge-repeat' }, 'Previous concern') : null,
        c.awaitingPt ? h('span', { class: 'badge badge-awaiting' }, AWAITING_PT) : null),
      concernFields(c, { onTeacher }),
      concernActions(c, { hideNotes }),
      concernSource(c)));
}

// ---- Teacher page -------------------------------------------------------------------

function teacherView(ctx) {
  const { model, dash, set, filtered, deptClass, onPupil } = ctx;
  const name = dash.teacher;
  const back = h('button', { type: 'button', class: 'link', 'data-testid': 'teacher-back', onclick: () => set({ teacher: null }) }, '← Back');
  const { concerns, pupils: groups } = memo.teacher(model.concerns, name);
  if (!concerns.length) return h('section', { class: 'card' }, back, h('p', {}, 'This teacher has no concerns in the loaded data.'));
  const inFilter = new Set(filtered.map((c) => c.id));
  const outside = concerns.filter((c) => !inFilter.has(c.id)).length;
  const counted = (f) => countBy(concerns, f).map((r) => ({ key: r.key, count: r.count }));
  const depts = counted((c) => c.department);
  const awaiting = concerns.filter((c) => c.awaitingPt).length;
  const filteredTo = dash.filters.teacher === name;
  const dates = concerns.filter((c) => c.date);
  const onkeydown = (e) => { if (e.key === 'Escape') set({ teacher: null }); };

  return h('section', { class: 'card profile teacher', 'data-testid': 'teacher', 'aria-labelledby': 'teacher-heading', onkeydown },
    h('div', { class: 'card-head' },
      h('h2', { id: 'teacher-heading', tabindex: '-1', 'data-testid': 'teacher-name' }, name),
      h('div', { class: 'card-actions' },
        h('button', {
          type: 'button', id: 'teacher-filter', class: 'secondary screen-only', 'data-testid': 'teacher-filter', 'aria-pressed': String(filteredTo),
          onclick: () => set({ filters: { ...dash.filters, teacher: filteredTo ? '' : name }, ...LIMITS }),
        }, filteredTo ? 'Remove the teacher filter' : 'Filter the dashboard to this teacher'),
        back)),
    h('p', { class: 'muted' }, 'Teacher'),
    h('div', { class: 'tiles' },
      tile(concerns.length, concerns.length === 1 ? 'concern' : 'concerns', 'tc-concerns'),
      tile(groups.length, groups.length === 1 ? 'pupil' : 'pupils', 'tc-pupils'),
      tile(awaiting, 'awaiting PT action', 'tc-awaiting')),
    h('dl', { class: 'facts' },
      h('div', { class: 'fact' }, h('dt', {}, depts.length === 1 ? 'Department' : 'Departments'),
        h('dd', {}, chipList(depts.map((r) => chip(r.key, { cls: deptClass(r.key), count: r.count })), 'tc-depts'))),
      h('div', { class: 'fact' }, h('dt', {}, 'Subjects'), h('dd', {}, chipList(counted((c) => c.subject).map((r) => chip(r.key, { count: r.count })), 'tc-subjects'))),
      h('div', { class: 'fact' }, h('dt', {}, 'Levels'), h('dd', {}, chipList(counted((c) => c.level).map((r) => chip(r.key, { count: r.count })), 'tc-levels'))),
      h('div', { class: 'fact' }, h('dt', {}, 'Concern themes'), h('dd', {}, chipList(countThemes(concerns).map((t) => chip(t.key, { count: t.total })), 'tc-themes'))),
      dates.length ? h('div', { class: 'fact' }, h('dt', {}, 'Dates'), h('dd', { class: 'fact-text' }, `${formatDate(dates[0].date)} to ${formatDate(dates.at(-1).date)}`)) : null),
    outside ? h('p', { class: 'muted small' }, `Shows every concern from this teacher. ${plural(outside, 'of them is', 'of them are')} outside the current filters.`) : null,
    h('div', { class: 'timeline-head' },
      h('h3', {}, 'Concerns by pupil'),
      expandAllButton(concerns, dash.expanded, ctx.onToggle, 'teacher-expand-all')),
    h('div', { class: 'tl-groups', 'data-testid': 'teacher-groups' }, groups.map((g, i) => {
      const p = g.first;
      const waiting = g.rows.filter((c) => c.awaitingPt).length;
      const subjects = [...new Set(g.rows.map((c) => [c.subject, c.level].filter(Boolean).join(' ')).filter(Boolean))].join(', ');
      return h('section', { class: 'tl-group', 'data-testid': 'teacher-group' },
        h('h4', { class: 'tl-group-head' },
          g.candidateNumber
            ? h('button', { type: 'button', class: 'link pupil-link tl-group-name', 'data-cn': g.candidateNumber, 'data-testid': 'pupil-link', onclick: () => onPupil(g.candidateNumber) }, displayName(p, dash.mask))
            : h('span', { class: 'tl-group-name' }, 'No candidate number'),
          h('span', { class: 'tl-group-count' }, plural(g.rows.length, 'concern')),
          waiting ? h('span', { class: 'badge badge-awaiting' }, `${waiting} awaiting PT`) : null,
          subjects ? h('span', { class: 'tl-group-context' }, subjects) : null),
        concernList({
          ...listOpts(ctx), onFilter: null, onTeacher: null, rows: g.rows, idPrefix: `tc${i}`, rowTestid: 'teacher-row', outside: inFilter,
          caption: `Concerns about this pupil from ${name}, oldest first.`, columns: ['date', 'subject', 'concern', 'teacherAction', 'ptAction'],
          widths: TEACHER_WIDTHS, hideHead: i > 0,
        }));
    })));
}

// ---- Shell -------------------------------------------------------------------------

/**
 * @param {{ model, dash, today: Date, fileName: string, onChange: (patch) => void, onBack: () => void, onReset: () => void,
 *   onPrint: (kind: 'profile'|'table'|'summary') => void }} o
 */
export function renderDashboard({ model, dash, today, fileName, onChange, onBack, onReset, onPrint }) {
  const set = onChange;
  const filtered = memo.filtered(model.concerns, dash.filters);
  const deptClass = memo.deptClass(model.departments);
  const ctx = {
    model, dash, set, today, rows: filtered, filtered, onPrint, deptClass,
    onPupil: (profile) => set({ profile }),
    onTeacher: (teacher) => set({ teacher, profile: null }),
    // Selecting a value filters the whole dashboard to it; selecting it again removes the filter.
    filterBy: (key, value) => set({ filters: { ...dash.filters, [key]: dash.filters[key] === value ? '' : value }, ...LIMITS }),
    onToggle: (ids, open) => {
      const expanded = { ...dash.expanded };
      for (const id of ids) { if (open) expanded[id] = true; else delete expanded[id]; }
      set({ expanded });
    },
  };
  const drill = dash.profile ? 'profile' : dash.teacher ? 'teacher' : null;

  // Tabs follow the ARIA tabs pattern: one Tab stop, then arrow keys, Home and End.
  const openTab = (id) => { set({ tab: id, profile: null, teacher: null }); document.getElementById(`tab-${id}`)?.focus(); };
  const onTabKey = (e) => {
    const i = TABS.findIndex((t) => t.id === dash.tab);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault();
    openTab(TABS[(to + TABS.length) % TABS.length].id);
  };
  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Dashboard views', onkeydown: onTabKey },
    TABS.map((t) => h('button', {
      type: 'button', role: 'tab', id: `tab-${t.id}`, 'aria-selected': String(!drill && dash.tab === t.id),
      tabindex: dash.tab === t.id ? '0' : '-1',
      'aria-controls': 'dash-panel', class: `tab${!drill && dash.tab === t.id ? ' current' : ''}`, 'data-testid': `tab-${t.id}`,
      onclick: () => set({ tab: t.id, profile: null, teacher: null }),
    }, t.label)));

  let content;
  if (drill === 'profile') content = profileView(ctx);
  else if (drill === 'teacher') content = teacherView(ctx);
  else if (dash.tab === 'pupils') content = pupils(ctx);
  else if (dash.tab === 'followup') content = followUp(ctx);
  else if (dash.tab === 'departments') content = departments(ctx);
  else content = overview(ctx);

  return attachTooltip(h('div', { class: 'dashboard', 'data-testid': 'dashboard' },
    h('div', { class: 'dash-head' },
      h('div', {},
        h('h2', { id: 'dashboard-heading', tabindex: '-1' }, 'Dashboard'),
        h('p', { class: 'muted small' }, `${fileName} · ${plural(model.departments.length, 'sheet')}`)),
      privacyBar({ dash, set }),
      h('div', { class: 'dash-links' },
        h('button', { type: 'button', id: 'print-summary', class: 'link', 'data-testid': 'print-summary', onclick: () => onPrint('summary') }, 'Print summary (counts only)…'),
        h('button', { type: 'button', class: 'link', onclick: onBack }, 'Back to data check'),
        h('button', { type: 'button', class: 'link', 'data-testid': 'close-file', onclick: onReset }, 'Close this file'))),
    filterBar(ctx),
    filterStatus(ctx),
    tabs,
    h('div', {
      id: 'dash-panel', role: 'tabpanel', 'aria-labelledby': drill ? null : `tab-${dash.tab}`,
      'aria-label': drill === 'profile' ? 'Pupil profile' : drill === 'teacher' ? 'Teacher' : null, class: 'dash-panel',
    }, content),
  ));
}
