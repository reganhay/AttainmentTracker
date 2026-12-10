/**
 * The DHT's view of departments (one PT each): "Departments at a glance" and
 * "Concern themes" on the Overview, and a full page for one department or one
 * theme to dig into the data.
 *
 * Open or filter: selecting a department's or theme's NAME opens its page;
 * the "Filter" button next to it narrows the whole dashboard to it instead.
 * Both are explained on screen. Pages follow the filters, except the filter
 * for the page's own department or theme.
 *
 * Nothing here carries meaning by colour alone: every flag has a symbol and
 * words, every bar has its number beside it, and charts have a table view.
 */
import { h } from './dom.js';
import { formatDate } from '../ingest/values.js';
import { concernsPerWeek, WAIT_BANDS } from '../dashboard/aggregate.js';
import { describeFilters } from '../dashboard/filters.js';
import { memoLast } from '../dashboard/memo.js';
import {
  addFlags, DEPT_SORTS, EXHAUSTED, groupSignals, REFERRED, SIGNAL_RULES, sortDepartments, SPARK_WEEKS, TREND_WEEKS,
} from '../dashboard/signals.js';
import { THEME_ORDER } from '../dashboard/themes.js';
import { LEVEL_ORDER } from '../model/concerns.js';
import { applyFilters } from '../dashboard/filters.js';
import { barChart, tableView, weekChart } from './charts.js';
import { PAGE } from './concernTable.js';
import { chip, chipList, concernList, expandAllButton, tile } from './concernList.js';

const fmt = (n) => n.toLocaleString('en-GB');
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th'}`;
const widthSpan = (p) => { const el = h('span', {}); el.style.width = `${p}%`; return el; };
const BANDS = WAIT_BANDS.filter((b) => b.id !== 'nodate');

export const pageKey = (kind, key) => `${kind}:${key}`;

const memo = {
  noDept: memoLast((f) => ({ ...f, department: '' })),
  noTheme: memoLast((f) => ({ ...f, theme: '' })),
  rowsNoDept: memoLast(applyFilters),
  rowsNoTheme: memoLast(applyFilters),
  dept: memoLast((rows, today, order) => addFlags(groupSignals(rows, (c) => [c.department], { today, order }))),
  theme: memoLast((rows, today) => groupSignals(rows, (c) => c.themes ?? [], { today, order: THEME_ORDER })),
  deptRows: memoLast((rows, key) => rows.filter((c) => c.department === key)),
  themeRows: memoLast((rows, key) => rows.filter((c) => c.themes?.includes(key))),
  weeks: memoLast(concernsPerWeek),
  school: memoLast((rows) => groupSignals(rows, () => [], { today: new Date() }).school),
  sort: memoLast((rows, key, dir, sortRows) => sortRows(rows, key, dir)),
};

/** "Filter" toggle beside a department or theme. */
function filterButton({ id, key, label, active, onClick, testid }) {
  return h('button', {
    type: 'button', id, class: `filter-toggle${active ? ' pressed' : ''}`, 'aria-pressed': String(active), 'data-testid': testid,
    'aria-label': active ? `Remove the filter for ${key}` : `Filter the whole dashboard to ${key}`, title: active ? 'Remove this filter' : 'Filter the whole dashboard to this',
    onclick: (e) => { e.stopPropagation(); onClick(); },
  }, h('span', { 'aria-hidden': 'true' }, active ? '✓ ' : ''), label ?? (active ? 'Filtered' : 'Filter'));
}

/** Waiting concerns as one bar split by wait band, with the counts in words beside it. */
function waitBar(bands) {
  const total = BANDS.reduce((n, b) => n + bands[b.id], 0) + (bands.nodate ?? 0);
  const bar = h('span', { class: 'waitbar', 'aria-hidden': 'true' });
  for (const b of [...BANDS, { id: 'nodate' }]) {
    const n = bands[b.id] ?? 0;
    if (!n) continue;
    const seg = h('span', { class: `wb wb-${b.id}` });
    seg.style.flexGrow = String(n);
    bar.append(seg);
  }
  const words = [...BANDS, ...(bands.nodate ? [WAIT_BANDS.at(-1)] : [])].filter((b) => bands[b.id])
    .map((b) => h('span', { class: `wb-text wb-text-${b.id}` }, h('span', { class: `wb-key wb-${b.id}`, 'aria-hidden': 'true' }), `${fmt(bands[b.id])} ${b.id === 'nodate' ? 'no date' : b.short.toLowerCase()}`));
  return total ? [bar, h('span', { class: 'wb-words' }, words)] : h('span', { class: 'muted small' }, 'None waiting');
}

/** Concerns per week as tiny columns on a shared scale (decorative: the numbers are in words beside it). */
function sparkline(weeks, max) {
  const box = h('span', { class: 'spark', 'aria-hidden': 'true' });
  weeks.forEach((n, i) => {
    const col = h('span', { class: `spark-col${i >= SPARK_WEEKS - TREND_WEEKS ? ' recent' : ''}` });
    col.style.height = `${max ? Math.max(n ? 8 : 2, (n / max) * 100) : 2}%`;
    box.append(col);
  });
  return box;
}

function trendWords(g) {
  const diff = g.recent - g.previous;
  const dir = diff > 0 ? ['▲', 'up'] : diff < 0 ? ['▼', 'down'] : ['=', 'same'];
  return h('span', { class: 'trend' },
    h('span', { 'aria-hidden': 'true', class: 'trend-mark' }, `${dir[0]} `),
    `Last ${TREND_WEEKS} weeks: ${fmt(g.recent)} (${fmt(g.previous)} the ${TREND_WEEKS} before${diff ? `, ${dir[1]} ${fmt(Math.abs(diff))}` : ''})`);
}

function flagList(flags, testid) {
  return h('ul', { class: 'flags', 'data-testid': testid },
    flags.length
      ? flags.map((f) => h('li', { class: `flag flag-${f.id}` }, h('span', { class: 'flag-icon', 'aria-hidden': 'true' }, '⚑'), f.text))
      : h('li', { class: 'flag-none' }, h('span', { 'aria-hidden': 'true' }, '✓ '), 'Nothing stands out'));
}

function windowNote(window) {
  if (!window) return null;
  return `“Last ${TREND_WEEKS} weeks” is ${formatDate(window.recentFrom)} to ${formatDate(window.end)}; the small columns show the last ${SPARK_WEEKS} weeks, a week each.`;
}

// ---- Overview: Departments at a glance ---------------------------------------------------

export function departmentsAtAGlance(ctx) {
  const { model, rows, dash, set, today, deptClass, filterBy, openPage } = ctx;
  const sig = memo.dept(rows, today, model.departments);
  const school = memo.school(rows);
  const list = sortDepartments(sig, dash.deptSort);
  const max = Math.max(1, ...sig.flatMap((g) => g.weeks));
  const byConcerns = [...sig].sort((a, b) => b.concerns - a.concerns);
  const { window } = memo.theme(rows, today);
  const toFollowUp = (department) => set({ tab: 'followup', filters: { ...dash.filters, department }, followBand: '', pages: [], ...ctx.limits });
  const flagged = sig.filter((g) => g.flags.length).length;

  return h('section', { class: 'pt-section', 'data-testid': 'dept-glance', 'aria-labelledby': 'glance-heading' },
    h('div', { class: 'pt-section-head' },
      h('h3', { id: 'glance-heading' }, 'Departments at a glance'),
      sig.length > 1 ? h('label', { class: 'filter inline' }, h('span', {}, 'Order'),
        h('select', { id: 'dept-sort', 'data-testid': 'dept-sort', onchange: (e) => set({ deptSort: e.target.value }) },
          DEPT_SORTS.map((o) => h('option', { value: o.id, selected: dash.deptSort === o.id }, o.label)))) : null),
    sig.length ? [
      h('p', { class: 'pt-lead', 'data-testid': 'glance-summary' },
        flagged ? `${plural(flagged, 'department')} of ${sig.length} ${flagged === 1 ? 'has' : 'have'} something that stands out (⚑).` : 'No department stands out from the others.',
        ' Select a department\'s name to open its page. ', h('strong', {}, 'Filter'), ' narrows the whole dashboard to it instead.'),
      h('div', { class: 'dept-cards' }, list.map((g) => {
        const i = model.departments.indexOf(g.key);
        const rank = byConcerns.indexOf(g) + 1;
        const theme = [...g.themes].filter((t) => t.key !== 'Not given').sort((a, b) => b.total - a.total).slice(0, 3);
        return h('article', { class: `dept-card ${deptClass(g.key)}${g.flags.length ? ' flagged' : ''}`, 'data-testid': 'glance-row', 'data-dept': g.key, 'aria-labelledby': `dept-name-${i}` },
          h('div', { class: 'dept-card-head' },
            h('h4', { id: `dept-name-${i}` },
              h('button', {
                type: 'button', id: `open-dept-${i}`, class: 'link dept-open', 'data-page': pageKey('department', g.key), 'data-testid': 'open-department',
                title: 'Open this department\'s page', onclick: () => openPage('department', g.key),
              }, g.key, h('span', { 'aria-hidden': 'true' }, ' →'), h('span', { class: 'visually-hidden' }, ': open page'))),
            filterButton({ id: `filter-dept-${i}`, key: g.key, active: dash.filters.department === g.key, onClick: () => filterBy('department', g.key), testid: 'filter-department-toggle' })),
          flagList(g.flags, 'dept-flags'),
          h('dl', { class: 'dept-metrics' },
            h('div', { class: 'metric metric-wait' },
              h('dt', {}, 'Awaiting PT action'),
              h('dd', {},
                h('span', { class: 'metric-line' },
                  g.awaiting
                    ? h('button', {
                      type: 'button', id: `glance-awaiting-${i}`, class: 'metric-value link', 'data-testid': 'glance-awaiting',
                      'aria-label': `${fmt(g.awaiting)} awaiting PT action in ${g.key}: see them in Follow-up`, onclick: () => toFollowUp(g.key),
                    }, fmt(g.awaiting))
                    : h('span', { class: 'metric-value' }, '0'),
                  g.oldestDays != null ? h('span', { class: 'metric-sub' }, `oldest ${plural(g.oldestDays, 'day')}`) : null),
                waitBar(g.bands))),
            h('div', { class: 'metric metric-volume' },
              h('dt', {}, 'Concerns'),
              h('dd', {},
                h('span', { class: 'metric-line' },
                  h('span', { class: 'metric-value', 'data-testid': 'glance-concerns' }, fmt(g.concerns)),
                  h('span', { class: 'metric-sub', 'data-testid': 'glance-pupils' }, `${plural(g.pupils, 'pupil')}${sig.length > 1 ? ` · ${ordinal(rank)} most of ${sig.length}` : ''}`)),
                h('span', { class: 'metric-line' }, sparkline(g.weeks, max), trendWords(g)))),
            h('div', { class: 'metric metric-escalation' },
              h('dt', {}, 'Escalated'),
              h('dd', {},
                h('span', { class: 'metric-line' },
                  h('span', { class: 'metric-value' }, `${g.escalatedPct}%`),
                  h('span', { class: 'metric-sub' }, `${fmt(g.escalated)} referred to Guidance or supports exhausted · whole school ${school.escalatedPct}%`)),
                h('span', { class: 'small' }, `${plural(g.repeat, 'repeat concern')} (${g.repeatPct}%)`))),
            h('div', { class: 'metric metric-themes' },
              h('dt', {}, 'Main themes'),
              h('dd', {}, theme.length
                ? h('ul', { class: 'mini-themes' }, theme.map((t) => h('li', {},
                  h('span', { class: 'mini-theme-name', title: t.key }, t.key),
                  h('span', { class: 'mini-bar', 'aria-hidden': 'true' }, widthSpan(t.pct)),
                  h('span', { class: 'mini-theme-pct' }, `${t.pct}%`))))
                : h('span', { class: 'muted small' }, 'No concern text given')))));
      })),
      h('details', { class: 'chart-table how', 'data-testid': 'signal-rules' },
        h('summary', {}, 'How the ⚑ signals are worked out'),
        h('ul', {}, SIGNAL_RULES.map((r) => h('li', {}, h('strong', {}, `${r.label}: `), r.rule, '.')),
          h('li', {}, 'Escalated: concerns with the teacher action “Referred to Guidance” or the PT action “All supports exhausted”. Repeat: marked Previous Concern, or a second concern about the same pupil in the same subject.'),
          h('li', {}, 'The workbook has no class sizes or staff numbers, so departments are compared with each other. Everything follows the filters at the top.')),
        windowNote(window) ? h('p', { class: 'small' }, windowNote(window)) : null),
      tableView('Departments at a glance',
        ['Department', 'Concerns', 'Pupils', 'Awaiting PT', '4+ weeks', '2–4 weeks', 'Under 2 weeks', 'Escalated %', 'Repeat', `Last ${TREND_WEEKS} weeks`, `${TREND_WEEKS} before`, 'Signals'],
        sig.map((g) => [g.key, fmt(g.concerns), fmt(g.pupils), fmt(g.awaiting), fmt(g.bands.old), fmt(g.bands.mid), fmt(g.bands.new), `${g.escalatedPct}%`, fmt(g.repeat), fmt(g.recent), fmt(g.previous), fmt(g.flags.length)])),
    ] : h('p', { class: 'muted chart-empty' }, 'No concerns match the filters.'));
}

// ---- Overview: Concern themes ----------------------------------------------------------

export function themesOverview(ctx) {
  const { rows, dash, today, deptClass, filterBy, openPage } = ctx;
  const { groups, window } = memo.theme(rows, today);
  const max = Math.max(1, ...groups.map((g) => g.concerns));
  return h('section', { class: 'pt-section', 'data-testid': 'chart-themes', 'aria-labelledby': 'themes-heading' },
    h('div', { class: 'pt-section-head' }, h('h3', { id: 'themes-heading' }, 'Concern themes')),
    groups.length ? [
      h('p', { class: 'pt-lead' }, 'Select a theme\'s name to open its page, broken down by department. ', h('strong', {}, 'Filter'), ' narrows the whole dashboard to it instead.'),
      h('ol', { class: 'theme-rows' }, groups.map((g, i) => {
        const bar = h('span', { class: 'bar series-1' });
        bar.style.width = `${(g.concerns / max) * 100}%`;
        const share = rows.length ? Math.round((g.concerns / rows.length) * 100) : 0;
        return h('li', { class: `theme-row${dash.filters.theme === g.key ? ' selected' : ''}`, 'data-testid': 'theme-row', 'data-theme': g.key, 'data-tip-value': fmt(g.concerns), 'data-tip-label': `${g.key} (concerns)` },
          h('button', {
            type: 'button', id: `open-theme-${i}`, class: 'link theme-open', 'data-page': pageKey('theme', g.key), 'data-testid': 'open-theme',
            title: 'Open this theme\'s page', onclick: () => openPage('theme', g.key),
          }, g.key, h('span', { 'aria-hidden': 'true' }, ' →'), h('span', { class: 'visually-hidden' }, ': open page')),
          h('span', { class: 'theme-bar' }, h('span', { class: 'bar-track', 'aria-hidden': 'true' }, bar), h('span', { class: 'bar-value' }, fmt(g.concerns)),
            h('span', { class: 'theme-share' }, `${share}% of concerns`)),
          h('span', { class: 'theme-detail' },
            trendWords(g),
            h('span', { class: 'theme-depts' }, 'Most in ', g.departments.slice(0, 3).map((d) => chip(d.key, { cls: deptClass(d.key), count: d.total })))),
          filterButton({ id: `filter-theme-${i}`, key: g.key, active: dash.filters.theme === g.key, onClick: () => filterBy('theme', g.key), testid: 'filter-theme-toggle' }));
      })),
      h('p', { class: 'muted small theme-note', 'data-testid': 'theme-note' },
        `Themes are found from words in the Attainment Concern column (for example “attend”, “behav”, “results”, “homework”). A concern can mention more than one theme, so the themes can add up to more than ${plural(rows.length, 'concern')}. `,
        windowNote(window) ?? ''),
      tableView('Concern themes', ['Theme', 'Concerns', 'Pupils', 'Awaiting PT', `Last ${TREND_WEEKS} weeks`, `${TREND_WEEKS} before`, 'Most in'],
        groups.map((g) => [g.key, fmt(g.concerns), fmt(g.pupils), fmt(g.awaiting), fmt(g.recent), fmt(g.previous), g.departments.slice(0, 3).map((d) => `${d.key} ${d.total}`).join(', ')])),
    ] : h('p', { class: 'muted chart-empty' }, 'No concerns match the filters.'));
}

// ---- Department and theme pages --------------------------------------------------------

function pageShell(ctx, { kind, key, title, subtitle, filterKey, children }) {
  const { dash, set, filterBy, closePage } = ctx;
  const active = dash.filters[filterKey] === key;
  const other = describeFilters({ ...dash.filters, [filterKey]: '' });
  const onkeydown = (e) => { if (e.key === 'Escape') closePage(); };
  return h('section', { class: `card profile pt-page ${kind === 'department' ? ctx.deptClass(key) : ''}`, 'data-testid': `${kind}-page`, 'aria-labelledby': 'page-heading', onkeydown },
    h('div', { class: 'card-head' },
      h('h2', { id: 'page-heading', tabindex: '-1', 'data-testid': 'page-name' }, title),
      h('div', { class: 'card-actions' },
        h('button', {
          type: 'button', id: 'page-filter', class: 'secondary screen-only', 'data-testid': 'page-filter', 'aria-pressed': String(active),
          onclick: () => filterBy(filterKey, key),
        }, active ? `Remove the ${kind === 'department' ? 'department' : 'theme'} filter` : `Filter the dashboard to ${key}`),
        h('button', { type: 'button', class: 'link', id: 'page-back', 'data-testid': 'page-back', onclick: closePage }, '← Back'))),
    h('p', { class: 'muted' }, subtitle, other ? ` Following your filters: ${other}.` : ''),
    children);
}

function bandButtons(ctx, g, kind, key) {
  const { dash, set } = ctx;
  const go = (band) => set({
    tab: 'followup', pages: [], followBand: band, ...ctx.limits,
    filters: { ...dash.filters, ...(kind === 'department' ? { department: key } : { theme: key }) },
  });
  return h('div', { class: 'bands', role: 'group', 'aria-label': 'How long concerns have waited for PT action', 'data-testid': 'page-bands' },
    WAIT_BANDS.filter((b) => b.id !== 'nodate' || g.bands.nodate).map((b) => h('button', {
      type: 'button', id: `page-band-${b.id}`, class: `band band-${b.id}`, 'data-testid': `page-band-${b.id}`, onclick: () => go(b.id),
    }, h('span', { class: 'band-value' }, fmt(g.bands[b.id])), h('span', { class: 'band-label' }, b.id === 'nodate' ? 'no date' : `waiting ${b.label.toLowerCase()}`),
    h('span', { class: 'visually-hidden' }, ': see them in Follow-up'))));
}

function escalationFigure(g, school) {
  const line = (label, n, extra = '') => h('li', {}, h('span', { class: 'esc-value' }, fmt(n)), h('span', {}, ` ${label}`), extra ? h('span', { class: 'muted' }, ` ${extra}`) : null);
  return h('figure', { class: 'chart', 'data-testid': 'page-escalation' },
    h('figcaption', {}, 'Escalation and repeat concerns'),
    h('ul', { class: 'esc-list' },
      line(`referred to Guidance (teacher action “${REFERRED}”)`, g.referred),
      line(`with all supports exhausted (PT action “${EXHAUSTED}”)`, g.exhausted),
      line('escalated in all', g.escalated, `(${g.escalatedPct}% of concerns; whole school ${school.escalatedPct}%)`),
      line(g.repeat === 1 ? 'repeat concern' : 'repeat concerns', g.repeat, `(${g.repeatPct}%: marked Previous Concern, or another concern about the same pupil and subject)`)));
}

const PAGE_WIDTHS = { date: '7rem', pupil: '11rem', department: '10rem', subject: '10rem', teacher: '7.5rem', teacherAction: '12rem', ptAction: '10rem' };

function pageRows(ctx, rows, { columns, caption, sortRows, widths = PAGE_WIDTHS }) {
  const { dash, set } = ctx;
  const sorted = memo.sort(rows, dash.pageSort.key, dash.pageSort.dir, sortRows);
  const shown = sorted.slice(0, dash.pageLimit);
  return [
    h('div', { class: 'timeline-head' },
      h('h3', {}, 'Concerns'),
      h('span', { class: 'muted', 'data-testid': 'page-count', 'data-announce': '' }, plural(rows.length, 'concern')),
      expandAllButton(shown, dash.expanded, ctx.onToggle, 'page-expand-all')),
    shown.length ? concernList({
      ...ctx.listOpts, onFilter: null, rows: shown, idPrefix: 'pg', caption, columns, rowTestid: 'page-row', widths,
      sort: dash.pageSort, onSort: (pageSort) => set({ pageSort }),
    }) : h('p', { class: 'muted' }, 'No concerns match the filters.'),
    sorted.length > shown.length
      ? h('p', {}, h('button', { type: 'button', id: 'page-more', 'data-testid': 'page-more', 'data-focus-after': 'page-heading', onclick: () => set({ pageLimit: dash.pageLimit + PAGE }) },
        `Show ${Math.min(PAGE, sorted.length - shown.length)} more (${fmt(sorted.length - shown.length)} not shown)`))
      : null,
  ];
}

export function departmentPage(ctx, key, { countBy, sortRows }) {
  const { model, dash, today, filterBy, onTeacher, openPage } = ctx;
  const all = memo.rowsNoDept(model.concerns, memo.noDept(dash.filters));
  const rows = memo.deptRows(all, key);
  const sig = memo.dept(all, today, model.departments);
  const g = sig.find((x) => x.key === key);
  const school = memo.school(all);
  if (!g) {
    return pageShell(ctx, { kind: 'department', key, title: key, subtitle: 'Department.', filterKey: 'department', children: h('p', { 'data-testid': 'page-empty' }, 'No concerns from this department match the filters.') });
  }
  const counted = (f) => countBy(rows, f).map((r) => ({ key: r.key, total: r.count }));
  const pick = (k, hint) => ({ onSelect: (v) => filterBy(k, v), selected: dash.filters[k] || null, selectHint: hint, focusAfter: 'page-heading' });
  const days = rows.filter((c) => c.date).map((c) => c.date.getTime());

  return pageShell(ctx, {
    kind: 'department', key, title: key, filterKey: 'department',
    subtitle: `Department${days.length ? `: concerns from ${formatDate(new Date(Math.min(...days)))} to ${formatDate(new Date(Math.max(...days)))}` : ''}.`,
    children: [
      flagList(g.flags, 'page-flags'),
      h('div', { class: 'tiles' },
        tile(g.concerns, 'concerns', 'dp-concerns'),
        tile(g.pupils, g.pupils === 1 ? 'pupil' : 'pupils', 'dp-pupils'),
        tile(g.teachers, g.teachers === 1 ? 'teacher' : 'teachers', 'dp-teachers'),
        tile(g.awaiting, 'awaiting PT action', 'dp-awaiting'),
        tile(`${g.escalatedPct}%`, `escalated (whole school ${school.escalatedPct}%)`, 'dp-escalated'),
        tile(g.repeat, g.repeat === 1 ? 'repeat concern' : 'repeat concerns', 'dp-repeat')),
      h('h3', { class: 'section-head' }, 'Follow-up backlog'),
      g.awaiting ? [bandButtons(ctx, g, 'department', key), h('p', { class: 'muted small' }, 'Select a box to see those concerns in Follow-up.')]
        : h('p', {}, 'Every concern has a PT action.'),
      h('h3', { class: 'section-head' }, 'Over time'),
      h('p', { 'data-testid': 'page-trend' }, trendWords(g)),
      weekChart({ title: 'Concerns per week', testid: 'page-weeks', weeks: memo.weeks(rows) }),
      h('div', { class: 'chart-grid' },
        barChart({
          title: 'Teachers', testid: 'page-teachers', rows: counted((c) => c.teacher), onSelect: (t) => (t === 'Not given' ? null : onTeacher(t)),
          selectHint: 'Select a teacher to see their concerns, pupil by pupil.', dataOf: (t) => ({ 'data-teacher': t }),
        }),
        barChart({ title: 'Subjects', testid: 'page-subjects', rows: counted((c) => c.subject), ...pick('subject', 'Select a subject to filter to it.') }),
        barChart({ title: 'Levels', testid: 'page-levels', rows: countBy(rows, (c) => c.level, { order: LEVEL_ORDER }).map((r) => ({ key: r.key, total: r.count })), ...pick('level', 'Select a level to filter to it.') }),
        barChart({
          title: 'Concern themes', testid: 'page-themes', rows: g.themes.map((t) => ({ key: t.key, total: t.total })),
          onSelect: (t) => openPage('theme', t), selectHint: 'Select a theme to open its page.', dataOf: (t) => ({ 'data-page': pageKey('theme', t) }),
        }),
        escalationFigure(g, school)),
      pageRows(ctx, rows, { sortRows, caption: `Concerns from ${key}.`, columns: ['date', 'pupil', 'subject', 'teacher', 'concern', 'teacherAction', 'ptAction'], widths: PAGE_WIDTHS }),
    ],
  });
}

export function themePage(ctx, key, { sortRows }) {
  const { model, dash, today, openPage, deptClass } = ctx;
  const all = memo.rowsNoTheme(model.concerns, memo.noTheme(dash.filters));
  const rows = memo.themeRows(all, key);
  const sig = memo.theme(all, today);
  const g = sig.groups.find((x) => x.key === key);
  if (!g) {
    return pageShell(ctx, { kind: 'theme', key, title: key, subtitle: 'Concern theme.', filterKey: 'theme', children: h('p', { 'data-testid': 'page-empty' }, 'No concerns with this theme match the filters.') });
  }
  const share = all.length ? Math.round((g.concerns / all.length) * 100) : 0;
  // Each department's share of its own concerns that mention this theme: a department with few concerns can still stand out.
  const deptTotals = new Map();
  for (const c of all) deptTotals.set(c.department, (deptTotals.get(c.department) ?? 0) + 1);
  const ordered = [...g.departments].sort((a, b) => model.departments.indexOf(a.key) - model.departments.indexOf(b.key));

  return pageShell(ctx, {
    kind: 'theme', key, title: key, filterKey: 'theme',
    subtitle: `Concern theme: ${share}% of concerns mention it.`,
    children: [
      h('div', { class: 'tiles' },
        tile(g.concerns, 'concerns', 'tp-concerns'),
        tile(g.pupils, g.pupils === 1 ? 'pupil' : 'pupils', 'tp-pupils'),
        tile(g.departments.length, g.departments.length === 1 ? 'department' : 'departments', 'tp-departments'),
        tile(g.awaiting, 'awaiting PT action', 'tp-awaiting'),
        tile(`${g.escalatedPct}%`, `escalated (whole school ${sig.school.escalatedPct}%)`, 'tp-escalated')),
      h('div', { class: 'chart-grid' },
        barChart({
          title: 'By department', testid: 'page-departments', rows: g.departments.map((d) => ({ key: d.key, total: d.total })),
          onSelect: (d) => openPage('department', d), selectHint: 'Select a department to open its page.', dataOf: (d) => ({ 'data-page': pageKey('department', d) }),
        }),
        h('figure', { class: 'chart', 'data-testid': 'page-dept-share' },
          h('figcaption', {}, `Share of each department's concerns`),
          h('ul', { class: 'share-list' }, ordered.map((d) => {
            const p = Math.round((d.total / deptTotals.get(d.key)) * 100);
            const bar = h('span', { class: 'bar' });
            bar.style.width = `${p}%`;
            return h('li', { class: deptClass(d.key) },
              h('span', { class: 'share-name' }, d.key),
              h('span', { class: 'bar-track', 'aria-hidden': 'true' }, bar),
              h('span', { class: 'bar-value' }, `${p}%`),
              h('span', { class: 'muted small' }, ` ${fmt(d.total)} of ${fmt(deptTotals.get(d.key))}`));
          })),
          h('p', { class: 'muted small' }, 'How much of each department\'s own concerns mention this theme.'))),
      h('h3', { class: 'section-head' }, 'Follow-up backlog'),
      g.awaiting ? bandButtons(ctx, g, 'theme', key) : h('p', {}, 'Every concern has a PT action.'),
      h('h3', { class: 'section-head' }, 'Over time'),
      h('p', { 'data-testid': 'page-trend' }, trendWords(g)),
      weekChart({ title: 'Concerns per week', testid: 'page-weeks', weeks: memo.weeks(rows) }),
      pageRows(ctx, rows, { sortRows, caption: `Concerns that mention ${key}.`, columns: ['date', 'pupil', 'department', 'subject', 'teacher', 'concern', 'ptAction'] }),
    ],
  });
}
