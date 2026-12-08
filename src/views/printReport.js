/**
 * What goes on paper when a Print button is used (PLAN.md, Stage 5b):
 * a pupil profile, the concern rows that match the filters and search, or
 * a counts-only summary. Each report is built just before printing into a
 * container that is hidden on screen, and emptied straight after.
 */
import { h } from './dom.js';
import { describeFilters } from '../dashboard/filters.js';
import { searchConcerns, sortRows } from '../dashboard/aggregate.js';
import { summaryReport } from '../print/summary.js';
import { concernTable } from './concernTable.js';
import { profileView } from './dashboard.js';

const fmt = (n) => n.toLocaleString('en-GB');
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const noop = () => {};

export const PERSONAL_WATERMARK = 'PERSONAL DATA';
export const PERSONAL_FOOTER = 'Contains personal data about pupils. Keep it secure and shred it when no longer needed.';
export const SUMMARY_FOOTER = 'Summary: counts only. No names, candidate numbers or notes.';

export const SORT_LABELS = {
  date: 'date', department: 'department', surname: 'pupil', candidateNumber: 'candidate number', subject: 'subject',
  level: 'level', teacher: 'teacher', previousConcern: 'previous concern', concern: 'concern', teacherAction: 'teacher action',
  teacherNotes: 'teacher notes', ptActionLabel: 'PT action', ptNotes: 'PT notes',
};

/** The rows the whole-sheet table shows on screen (filters, then search), in its sort order. */
export function tableRows(filtered, dash) {
  const found = searchConcerns(filtered, dash.tableSearch, { includeNames: !dash.mask, includeNotes: !dash.hideNotes });
  return sortRows(found, dash.tableSort.key, dash.tableSort.dir);
}

function header({ title, personal, printedAt, lines }) {
  return [
    personal ? h('div', { class: 'print-watermark', 'aria-hidden': 'true', 'data-testid': 'print-watermark' }, PERSONAL_WATERMARK) : null,
    h('h1', { class: 'report-title' }, title),
    personal
      ? h('p', { class: 'print-warning report-warning', 'data-testid': 'report-warning' },
        h('strong', {}, 'Contains personal data about pupils. '),
        `Printed ${printedAt} from the Attainment Tracker Dashboard. `,
        'Keep it secure, do not leave it on the printer or unattended, and shred it when it is no longer needed.')
      : h('p', { class: 'print-warning report-warning', 'data-testid': 'report-warning' },
        h('strong', {}, 'Counts only: no names, candidate numbers, notes or teacher names. '),
        `Printed ${printedAt} from the Attainment Tracker Dashboard. `,
        'Small numbers can still point to a pupil: check it before sharing it beyond the school.'),
    h('ul', { class: 'report-meta' }, lines.filter(Boolean).map((l) => h('li', {}, l))),
  ];
}

const filterLine = (filters) => {
  const d = describeFilters(filters);
  return d ? `Filters: ${d}.` : 'Filters: none (all concerns).';
};

function profileReport({ model, dash, filtered, options, printedAt }) {
  const view = profileView({
    model, filtered, set: noop,
    dash: { ...dash, mask: !options.names, hideNotes: !options.notes },
  });
  return [
    header({
      title: 'Pupil profile', personal: true, printedAt,
      lines: [
        'Every concern recorded for this pupil in the loaded workbook, across all departments.',
        options.names ? null : 'Names are shown as initials.',
        options.notes ? null : 'Teacher and PT notes are left out.',
      ],
    }),
    view,
  ];
}

function tableReport({ dash, filtered, options, printedAt }) {
  const rows = tableRows(filtered, dash);
  const dir = dash.tableSort.dir === 'asc' ? 'ascending' : 'descending';
  return [
    header({
      title: 'Concern rows', personal: true, printedAt,
      lines: [
        filterLine(dash.filters),
        dash.tableSearch.trim() ? (dash.mask ? 'A search is applied.' : `Search: “${dash.tableSearch.trim()}”.`) : null,
        `${plural(rows.length, 'row')}, sorted by ${SORT_LABELS[dash.tableSort.key] ?? dash.tableSort.key} (${dir}).`,
        options.names ? null : 'Names are shown as initials.',
        options.notes ? null : 'Teacher and PT notes are left out.',
      ],
    }),
    rows.length
      ? concernTable({
        rows, search: '', sort: dash.tableSort, limit: Infinity, mask: !options.names, hideNotes: !options.notes,
        onSearch: noop, onSort: noop, onMore: noop, onPupil: noop, testid: 'report-rows', idPrefix: 'report',
      })
      : h('p', {}, 'No rows match.'),
  ];
}

function summaryTable(section) {
  return h('section', { class: 'report-section', 'data-testid': `summary-${section.id}` },
    h('h2', {}, section.title),
    section.rows.length
      ? h('table', { class: 'data summary' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, section.keyLabel), section.columns.map((c) => h('th', { scope: 'col', class: 'num' }, c)))),
        h('tbody', {}, section.rows.map(([key, ...nums]) => h('tr', {}, h('th', { scope: 'row' }, key), nums.map((n) => h('td', { class: 'num' }, fmt(n)))))))
      : h('p', {}, 'No concerns match the filters.'));
}

function summaryPrint({ model, dash, filtered, printedAt }) {
  const report = summaryReport(filtered);
  return [
    header({
      title: 'Attainment concerns: summary', personal: false, printedAt,
      lines: [
        filterLine(dash.filters),
        `${plural(filtered.length, 'concern')} of ${fmt(model.concerns.length)} in the loaded workbook (${plural(model.departments.length, 'department sheet')}).`,
      ],
    }),
    h('dl', { class: 'report-headline', 'data-testid': 'summary-headline' },
      report.headline.map((x) => h('div', {}, h('dt', {}, x.label), h('dd', {}, fmt(x.value))))),
    report.sections.map(summaryTable),
  ];
}

const BUILDERS = { profile: profileReport, table: tableReport, summary: summaryPrint };

/**
 * @param {{ kind: 'profile'|'table'|'summary', model, dash, filtered: object[], options: Record<string, boolean>, printedAt: string }} o
 */
export function buildPrintReport(o) {
  const el = h('div', { class: `print-report report-${o.kind}`, 'data-testid': `report-${o.kind}` }, BUILDERS[o.kind](o));
  // The report sits beside the live screen: drop ids so none are repeated, and
  // take its controls out of the keyboard order.
  for (const x of el.querySelectorAll('[id]')) x.removeAttribute('id');
  for (const x of el.querySelectorAll('button, input, select, details, summary')) x.setAttribute('tabindex', '-1');
  return el;
}

/** What the warning before printing says, for each kind of report. */
export function printSpec(kind, { model, dash, filtered }) {
  const keep = 'Keep it secure, don’t leave it on the printer or unattended, and shred it when it is no longer needed.';
  const pdf = 'If you choose “Save as PDF”, save it only somewhere secure and approved for pupil data, and delete it when it is no longer needed.';
  if (kind === 'profile') {
    const p = model.pupils.get(dash.profile);
    return {
      title: 'Print pupil profile',
      lead: `This printout contains personal data about a pupil: their candidate number and ${plural(p?.concernCount ?? 0, 'concern')} across ${plural(p?.departments.length ?? 0, 'department')}, with any notes you include.`,
      points: ['Print it only when you need it, for example for a Guidance meeting.', keep, pdf],
      options: [
        { key: 'names', label: 'The pupil’s name (otherwise initials)', checked: !dash.mask },
        { key: 'notes', label: 'Teacher and PT notes', checked: !dash.hideNotes },
      ],
    };
  }
  if (kind === 'table') {
    const n = tableRows(filtered, dash).length;
    return {
      title: 'Print concern rows',
      lead: `This printout contains personal data about pupils: all ${plural(n, 'row')} that match the current filters and search, not just the rows shown on screen.`,
      points: [n > 200 ? `That is a long printout (${plural(n, 'row')}). Narrow the filters first if you only need some of them.` : 'Narrow the filters or search first if you only need some of the rows.', keep, pdf],
      options: [
        { key: 'names', label: 'Pupil names (otherwise initials)', checked: !dash.mask },
        { key: 'notes', label: 'Teacher and PT notes', checked: !dash.hideNotes },
      ],
    };
  }
  return {
    title: 'Print summary (counts only)',
    tone: 'summary',
    lead: `This summary has counts only: no names, candidate numbers, notes or teacher names. It covers the ${plural(filtered.length, 'concern')} that match the current filters.`,
    points: [
      'Small numbers can still point to a pupil, for example a single concern in one subject at one level. Check it before sharing it beyond the school.',
      'Store it as you would any other internal school report.',
    ],
    options: [],
  };
}
