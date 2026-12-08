/**
 * The dashboard (PLAN.md, Stage 4): global filters, privacy toggles and the
 * Overview, Pupils, Follow-up and Departments & subjects tabs, plus the
 * pupil profile that links one pupil's concerns across departments.
 */
import { h } from './dom.js';
import { formatDate } from '../ingest/values.js';
import { AWAITING_PT } from '../model/concerns.js';
import {
  applyFilters, DATE_PRESETS, describeFilters, emptyFilters, FILTER_KEYS, FILTER_LABELS, filterOptions,
  hasFilters, matchingPreset, presetRange,
} from '../dashboard/filters.js';
import {
  byFieldAndType, countBy, departmentGlance, followUpRows, headline, PT_ACTION_ORDER, pupilRows, pupilTimeline,
  TEACHER_ACTION_ORDER,
} from '../dashboard/aggregate.js';
import { concernsAreFixedList, countThemes } from '../dashboard/themes.js';
import { displayName, HIDDEN_NOTE, sortName } from '../dashboard/privacy.js';
import { attachTooltip, barChart } from './charts.js';
import { concernTable, noteCell, PAGE, pupilButton } from './concernTable.js';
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
  followUp: memoLast(followUpRows),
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
  tab: 'overview', filters: emptyFilters(), mask: false, hideNotes: false,
  pupilSearch: '', pupilFilter: 'all', pupilLimit: 100,
  tableSearch: '', tableSort: { key: 'date', dir: 'desc' }, tableLimit: PAGE,
  followLimit: PAGE, profile: null, timelineGroup: 'date',
});

const fmt = (n) => n.toLocaleString('en-GB');
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

function tile(value, label, testid) {
  return h('div', { class: 'tile', 'data-testid': testid },
    h('span', { class: 'tile-value' }, fmt(value)), h('span', { class: 'tile-label' }, label));
}

// ---- Filter bar --------------------------------------------------------------

function filterBar({ model, dash, today, set }) {
  const f = dash.filters;
  const options = memo.options(model.concerns, f);
  const setFilters = (patch) => set({ filters: { ...f, ...patch }, tableLimit: PAGE, pupilLimit: 100, followLimit: PAGE });
  const session = model.quality.session;
  const preset = matchingPreset(f, today, session);

  const select = (key) => h('label', { class: 'filter' },
    h('span', {}, FILTER_LABELS[key]),
    h('select', { id: `filter-${key}`, 'data-testid': `filter-${key}`, onchange: (e) => setFilters({ [key]: e.target.value }) },
      h('option', { value: '', selected: !f[key] }, 'All'),
      options[key].map((o) => h('option', { value: o.value, selected: f[key] === o.value }, `${o.value} (${fmt(o.count)})`))));

  return h('section', { class: 'filters', 'aria-label': 'Filters', 'data-testid': 'filters' },
    h('label', { class: 'filter' },
      h('span', {}, 'Dates'),
      h('select', { id: 'filter-preset', 'data-testid': 'filter-preset', onchange: (e) => setFilters(presetRange(e.target.value, today, session)) },
        DATE_PRESETS.map((p) => h('option', { value: p.id, selected: preset === p.id }, p.label)),
        preset === 'custom' ? h('option', { value: 'custom', selected: true, disabled: true }, 'Custom range') : null)),
    h('label', { class: 'filter' }, h('span', {}, 'From'),
      h('input', { type: 'date', id: 'filter-from', 'data-testid': 'filter-from', value: f.from, onchange: (e) => setFilters({ from: e.target.value }) })),
    h('label', { class: 'filter' }, h('span', {}, 'To'),
      h('input', { type: 'date', id: 'filter-to', 'data-testid': 'filter-to', value: f.to, onchange: (e) => setFilters({ to: e.target.value }) })),
    FILTER_KEYS.map(select),
    h('button', { type: 'button', id: 'clear-filters', class: 'link clear-filters', 'data-testid': 'clear-filters', 'data-focus-after': 'filter-preset', disabled: !hasFilters(f), onclick: () => setFilters(emptyFilters()) }, 'Clear filters'),
  );
}

function privacyBar({ dash, set }) {
  const toggle = (key, label, hint) => h('label', { class: 'toggle', title: hint },
    h('input', { type: 'checkbox', id: `toggle-${key}`, 'data-testid': `toggle-${key}`, checked: dash[key], onchange: (e) => set({ [key]: e.target.checked }) }),
    label);
  return h('div', { class: 'privacy-toggles', role: 'group', 'aria-label': 'Screen-sharing options' },
    toggle('mask', 'Mask names', 'Show initials instead of names (for screen sharing or projecting)'),
    toggle('hideNotes', 'Hide notes', 'Hide teacher and PT notes (for screen sharing or projecting)'));
}

// ---- Tabs ----------------------------------------------------------------------

/** Departments at a glance: a table, so each department's numbers sit side by side. */
function glanceTable({ rows, dash, set, today }) {
  const list = memo.glance(rows, today);
  const max = Math.max(1, ...list.map((r) => r.concerns));
  const setDept = (department) => set({ filters: { ...dash.filters, department }, tableLimit: PAGE });
  const canSelect = !dash.filters.department;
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
          h('tbody', {}, list.map((r) => {
            const bar = h('span', { class: 'bar series-1', 'aria-hidden': 'true' });
            bar.style.width = `${(r.concerns / max) * 100}%`;
            return h('tr', { 'data-testid': 'glance-row' },
              h('th', { scope: 'row' }, canSelect
                ? h('button', { type: 'button', class: 'link', 'data-focus-after': 'filter-department', title: 'Filter the whole dashboard to this department', onclick: () => setDept(r.department) }, r.department)
                : r.department),
              h('td', { class: 'glance-bar-col' }, h('span', { class: 'glance-bar' }, h('span', { class: 'bar-track' }, bar), h('span', { class: 'bar-value' }, fmt(r.concerns)))),
              h('td', { class: 'num' }, fmt(r.pupils)),
              h('td', { class: 'num' }, r.awaiting ? h('span', { class: 'badge badge-awaiting' }, fmt(r.awaiting)) : '0'),
              h('td', { class: 'num' }, r.oldestWaitingDays == null ? '' : plural(r.oldestWaitingDays, 'day')));
          })))),
      canSelect ? h('p', { class: 'muted small' }, 'Select a department to filter the whole dashboard to it.') : null,
    ] : h('p', { class: 'muted chart-empty' }, 'No concerns match the filters.'));
}

function overview({ rows, set, dash, today }) {
  const head = memo.headline(rows);
  const setTheme = (theme) => set({ filters: { ...dash.filters, theme }, tableLimit: PAGE });
  return [
    h('div', { class: 'tiles', 'data-testid': 'overview-tiles' },
      tile(head.concerns, 'concerns', 'ov-concerns'),
      tile(head.pupils, 'pupils', 'ov-pupils'),
      tile(head.multiDepartmentPupils, 'pupils with concerns in more than one department', 'ov-multi'),
      tile(head.awaitingPt, 'concerns awaiting PT action', 'ov-awaiting')),
    h('div', { class: 'chart-grid overview-grid' },
      glanceTable({ rows, dash, set, today }),
      h('div', {},
        barChart({
          title: 'Concern themes', testid: 'chart-themes', rows: memo.themes(rows), focusAfter: 'filter-theme',
          onSelect: dash.filters.theme ? null : setTheme, selectHint: 'Select a theme to filter the whole dashboard to it.',
        }),
        h('p', { class: 'muted small theme-note', 'data-testid': 'theme-note' },
          `Themes are found from words in the Attainment Concern column (for example “attend”, “behav”, “results”, “homework”). A concern can mention more than one theme, so the bars can add up to more than ${plural(head.concerns, 'concern')}.`))),
  ];
}

function departments({ model, rows, dash, set, onPupil, onPrint }) {
  const b = memo.breakdowns(rows);
  // Split by concern type only when the column uses the fixed list; typed-in text would all be "Other".
  const byType = memo.fixedList(model.concerns);
  return [
    h('div', { class: 'chart-grid' },
      barChart({ title: byType ? 'Concerns by subject and type' : 'Concerns by subject', testid: 'chart-subjects', stacked: byType, rows: b.subjects }),
      barChart({ title: byType ? 'Concerns by level and type' : 'Concerns by level', testid: 'chart-levels', stacked: byType, rows: b.levels }),
      barChart({ title: 'Concerns by teacher', testid: 'chart-teachers', rows: b.teachers }),
      barChart({ title: 'Teacher action', testid: 'chart-teacher-action', rows: b.teacherAction }),
      barChart({ title: 'PT action', testid: 'chart-pt-action', rows: b.ptAction }),
    ),
    h('h3', { class: 'section-head' }, 'All concern rows'),
    concernTable({
      rows, search: dash.tableSearch, sort: dash.tableSort, limit: dash.tableLimit, mask: dash.mask, hideNotes: dash.hideNotes,
      onSearch: (tableSearch) => set({ tableSearch, tableLimit: PAGE }),
      onSort: (tableSort) => set({ tableSort }),
      onMore: (tableLimit) => set({ tableLimit }),
      onPupil, testid: 'all-rows', idPrefix: 'rows',
      onPrint: () => onPrint('table'),
    }),
  ];
}

const PUPIL_FILTERS = [
  { id: 'all', label: 'All pupils' },
  { id: 'multi', label: 'More than one department' },
  { id: 'three', label: 'Three or more departments' },
  { id: 'repeat', label: 'Repeat concerns' },
];

function pupils({ rows, dash, set, onPupil }) {
  const all = memo.pupils(rows);
  const q = dash.pupilSearch.trim().toLowerCase();
  const list = all.filter((p) => {
    if (dash.pupilFilter === 'multi' && p.departments.length < 2) return false;
    if (dash.pupilFilter === 'three' && !p.threePlus) return false;
    if (dash.pupilFilter === 'repeat' && !p.repeat) return false;
    if (!q) return true;
    if (p.candidateNumber.includes(q)) return true;
    return !dash.mask && p.names.some((n) => `${n.knownAs ?? ''} ${n.surname ?? ''}`.toLowerCase().includes(q));
  });
  const shown = list.slice(0, dash.pupilLimit);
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
        h('caption', { class: 'visually-hidden' }, 'Pupils with concerns, most concerns first'),
        h('thead', {}, h('tr', {}, ['Pupil', 'Candidate number', 'Concerns', 'Departments', 'Subjects', 'Awaiting PT', 'Latest concern']
          .map((x, i) => h('th', { scope: 'col', class: [2, 5].includes(i) ? 'num' : null }, x)))),
        h('tbody', {}, shown.map((p) => h('tr', { 'data-testid': 'pupil-row', class: p.threePlus ? 'highlight' : null },
          h('td', {},
            h('button', { type: 'button', class: 'link pupil-link', 'data-testid': 'pupil-link', 'data-cn': p.candidateNumber, onclick: () => onPupil(p.candidateNumber) }, sortName(p, dash.mask)),
            p.threePlus ? h('span', { class: 'badge badge-flag' }, '3+ departments') : null,
            p.repeat ? h('span', { class: 'badge badge-repeat' }, 'Repeat') : null),
          h('td', { class: 'mono' }, p.candidateNumber),
          h('td', { class: 'num' }, fmt(p.concernCount)),
          h('td', {}, `${p.departments.length}: ${p.departments.join(', ')}`),
          h('td', {}, p.subjects.join(', ')),
          h('td', { class: 'num' }, p.awaitingPt ? fmt(p.awaitingPt) : ''),
          h('td', {}, p.lastDate ? formatDate(p.lastDate) : '')))))) : h('p', { class: 'muted' }, 'No pupils match.'),
    list.length > shown.length
      ? h('p', {}, h('button', { type: 'button', id: 'pupil-more', 'data-focus-after': 'pupil-search', 'data-testid': 'pupil-more', onclick: () => set({ pupilLimit: dash.pupilLimit + 100 }) },
        `Show more (${fmt(list.length - shown.length)} not shown)`))
      : null,
  ];
}

function followUp({ rows, dash, set, today, onPupil }) {
  const list = memo.followUp(rows, today);
  const shown = list.slice(0, dash.followLimit);
  return [
    h('p', { 'data-testid': 'followup-summary' },
      list.length ? `${plural(list.length, 'concern')} ${list.length === 1 ? 'has' : 'have'} no PT action yet, oldest first.` : 'Every concern has a PT action.'),
    list.length ? barChart({ title: 'Awaiting PT action by department', testid: 'chart-awaiting', rows: countBy(list, (c) => c.department).map((r) => ({ key: r.key, total: r.count })) }) : null,
    list.length ? h('div', { class: 'table-wrap' },
      h('table', { class: 'data', 'data-testid': 'followup-table' },
        h('caption', { class: 'visually-hidden' }, 'Concerns awaiting PT action, oldest first'),
        h('thead', {}, h('tr', {}, ['Date', 'Days waiting', 'Department', 'Subject', 'Teacher', 'Pupil', 'Concern', 'Teacher action', 'Teacher notes']
          .map((x, i) => h('th', { scope: 'col', class: i === 1 ? 'num' : null }, x)))),
        h('tbody', {}, shown.map((c) => h('tr', { 'data-testid': 'followup-row' },
          h('td', {}, c.date ? formatDate(c.date) : 'No date'),
          h('td', { class: 'num' }, c.daysWaiting == null ? '' : fmt(c.daysWaiting)),
          h('td', {}, c.department), h('td', {}, c.subject ?? ''), h('td', {}, c.teacher ?? ''),
          h('td', {}, pupilButton(c, dash.mask, onPupil)),
          h('td', {}, c.concern ?? ''), h('td', {}, c.teacherAction ?? ''),
          noteCell(c.teacherNotes, dash.hideNotes)))))) : null,
    list.length > shown.length
      ? h('p', {}, h('button', { type: 'button', id: 'followup-more', 'data-focus-after': 'tab-followup', 'data-testid': 'followup-more', onclick: () => set({ followLimit: dash.followLimit + PAGE }) },
        `Show ${Math.min(PAGE, list.length - shown.length)} more (${fmt(list.length - shown.length)} not shown)`))
      : null,
  ];
}

// ---- Pupil profile ---------------------------------------------------------------

export function profileView({ model, dash, set, filtered, onPrint = null }) {
  const p = model.pupils.get(dash.profile);
  const back = h('button', { type: 'button', class: 'link', 'data-testid': 'profile-back', onclick: () => set({ profile: null }) }, '← Back');
  const print = onPrint ? h('button', { type: 'button', id: 'print-profile', class: 'secondary screen-only', 'data-testid': 'print-profile', onclick: () => onPrint('profile') }, 'Print profile…') : null;
  if (!p) return h('section', { class: 'card' }, back, h('p', {}, 'This pupil is not in the loaded data.'));
  const timeline = pupilTimeline(model.concerns, p.candidateNumber);
  const inFilter = new Set(filtered.map((c) => c.id));
  const hiddenByFilters = timeline.filter((c) => !inFilter.has(c.id)).length;
  // One colour per department, the same in the summary chips and on every timeline card.
  const deptClass = (d) => `dept-c${Math.max(0, p.departments.indexOf(d)) % DEPT_COLOURS}`;
  const group = TIMELINE_GROUPS.some((g) => g.id === dash.timelineGroup) ? dash.timelineGroup : 'date';

  const chipList = (items, testid, cls = () => null) => h('ul', { class: 'chip-list', 'data-testid': testid },
    items.map(({ key, count }) => h('li', { class: ['chip', cls(key)].filter(Boolean).join(' ') },
      h('span', { class: 'chip-text' }, key), count != null ? h('span', { class: 'chip-count', 'aria-label': `, ${count}` }, String(count)) : null)));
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
        h('dd', {}, chipList(p.departments.map((d) => ({ key: d, count: p.concernsByDepartment[d] })), 'pf-dept-list', deptClass))),
      h('div', { class: 'fact' }, h('dt', {}, 'Subjects'), h('dd', {}, chipList(counted((c) => c.subject), 'pf-subjects'))),
      h('div', { class: 'fact' }, h('dt', {}, 'Teachers'), h('dd', {}, chipList(counted((c) => c.teacher), 'pf-teachers'))),
      h('div', { class: 'fact' }, h('dt', {}, 'Concern themes'),
        h('dd', {}, chipList(countThemes(timeline).map((t) => ({ key: t.key, count: t.total })), 'pf-themes'))),
      p.firstDate ? h('div', { class: 'fact' }, h('dt', {}, 'Dates'), h('dd', { class: 'fact-text' }, `${formatDate(p.firstDate)} to ${formatDate(p.lastDate)}`)) : null),
    hiddenByFilters ? h('p', { class: 'muted small' }, `Shows every concern for this pupil. ${plural(hiddenByFilters, 'of them is', 'of them are')} outside the current filters.`) : null,
    h('div', { class: 'timeline-head' },
      h('h3', {}, 'Timeline'),
      h('div', { class: 'toolbar-group screen-only' },
        h('label', { for: 'tl-group' }, 'Group by '),
        h('select', { id: 'tl-group', 'data-testid': 'tl-group', onchange: (e) => set({ timelineGroup: e.target.value }) },
          TIMELINE_GROUPS.map((g) => h('option', { value: g.id, selected: group === g.id }, g.label))))),
    timelineView(timeline, group, { inFilter, deptClass, hideNotes: dash.hideNotes }));
}

const DEPT_COLOURS = 8;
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

function timelineCard(c, { inFilter, deptClass, hideNotes }) {
  const field = (label, value, cls = '') => h('div', { class: `tl-field ${cls}`.trim() },
    h('span', { class: 'tl-field-label' }, label), h('span', { class: 'tl-field-value' }, value ?? 'Not given'));
  const note = (label, text) => (text ? h('div', { class: 'tl-line' }, h('span', { class: 'tl-note-label' }, label),
    hideNotes ? h('span', { class: 'muted' }, HIDDEN_NOTE) : h('span', { class: 'note-text' }, text)) : null);
  return h('li', { class: `tl-item ${deptClass(c.department)}${inFilter.has(c.id) ? '' : ' outside'}`, 'data-testid': 'timeline-item' },
    h('div', { class: 'tl-card' },
      h('div', { class: 'tl-top' },
        h('span', { class: 'tl-date' }, c.date ? formatDate(c.date) : 'No date'),
        h('strong', { class: 'tl-concern' }, c.concern ?? 'Concern not given'),
        c.previousConcern === 'Yes' ? h('span', { class: 'badge badge-repeat' }, 'Previous concern') : null,
        c.awaitingPt ? h('span', { class: 'badge badge-awaiting' }, AWAITING_PT) : null),
      h('div', { class: 'tl-fields' },
        field('Department', c.department, 'tl-dept'),
        field('Subject', c.subject),
        field('Level', c.level),
        field('Teacher', c.teacher, 'tl-teacher')),
      h('div', { class: 'tl-actions' },
        h('div', { class: 'tl-col' },
          h('div', { class: 'tl-col-head' }, 'Teacher'),
          h('div', { class: 'tl-line' }, h('span', { class: 'tl-note-label' }, 'Action'), c.teacherAction ?? 'Not given'),
          note('Notes', c.teacherNotes)),
        h('div', { class: 'tl-col' },
          h('div', { class: 'tl-col-head' }, 'PT'),
          h('div', { class: 'tl-line' }, h('span', { class: 'tl-note-label' }, 'Action'),
            c.awaitingPt ? h('span', { class: 'badge badge-awaiting' }, AWAITING_PT) : c.ptAction),
          note('Notes', c.ptNotes))),
      h('div', { class: 'tl-source' }, `${c.department} row ${c.excelRow}`)));
}

// ---- Shell -------------------------------------------------------------------------

/**
 * @param {{ model, dash, today: Date, fileName: string, onChange: (patch) => void, onBack: () => void, onReset: () => void,
 *   onPrint: (kind: 'profile'|'table'|'summary') => void }} o
 */
export function renderDashboard({ model, dash, today, fileName, onChange, onBack, onReset, onPrint }) {
  const set = onChange;
  const filtered = memo.filtered(model.concerns, dash.filters);
  const onPupil = (profile) => set({ profile });
  const ctx = { model, dash, set, today, rows: filtered, onPupil, filtered, onPrint };

  // Tabs follow the ARIA tabs pattern: one Tab stop, then arrow keys, Home and End.
  const openTab = (id) => { set({ tab: id, profile: null }); document.getElementById(`tab-${id}`)?.focus(); };
  const onTabKey = (e) => {
    const i = TABS.findIndex((t) => t.id === dash.tab);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault();
    openTab(TABS[(to + TABS.length) % TABS.length].id);
  };
  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Dashboard views', onkeydown: onTabKey },
    TABS.map((t) => h('button', {
      type: 'button', role: 'tab', id: `tab-${t.id}`, 'aria-selected': String(!dash.profile && dash.tab === t.id),
      tabindex: dash.tab === t.id ? '0' : '-1',
      'aria-controls': 'dash-panel', class: `tab${!dash.profile && dash.tab === t.id ? ' current' : ''}`, 'data-testid': `tab-${t.id}`,
      onclick: () => set({ tab: t.id, profile: null }),
    }, t.label)));

  let content;
  if (dash.profile) content = profileView(ctx);
  else if (dash.tab === 'pupils') content = pupils(ctx);
  else if (dash.tab === 'followup') content = followUp(ctx);
  else if (dash.tab === 'departments') content = departments(ctx);
  else content = overview(ctx);

  const desc = describeFilters(dash.filters);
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
    h('p', { class: 'filter-status', 'data-announce': '', 'data-testid': 'filter-status' },
      desc ? `Showing ${fmt(filtered.length)} of ${plural(model.concerns.length, 'concern')}. ${desc}.` : `Showing all ${plural(model.concerns.length, 'concern')}.`),
    tabs,
    h('div', { id: 'dash-panel', role: 'tabpanel', 'aria-labelledby': dash.profile ? null : `tab-${dash.tab}`, 'aria-label': dash.profile ? 'Pupil profile' : null, class: 'dash-panel' }, content),
  ));
}
