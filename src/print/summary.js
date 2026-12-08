/**
 * The counts-only summary for reports (PLAN.md, Stage 5b). It holds numbers
 * and category labels only: no names, candidate numbers, notes or teacher
 * names. Values that are not in the usual category lists are folded into
 * "Other value", so a name typed into an action column can't reach it.
 */
import { CATEGORIES } from '../ingest/values.js';
import { AWAITING_PT, LEVEL_ORDER } from '../model/concerns.js';
import { CONCERN_TYPES, headline, OTHER, PT_ACTION_ORDER, TEACHER_ACTION_ORDER } from '../dashboard/aggregate.js';
import { concernsAreFixedList, countThemes } from '../dashboard/themes.js';

export const OTHER_VALUE = 'Other value';
export const NOT_GIVEN = 'Not given';

const TYPES = [...CONCERN_TYPES, OTHER];
const sortText = (a, b) => a.localeCompare(b, 'en-GB');

/** A known category value as it is, a blank as "Not given", anything else as "Other value". */
const known = (list, v) => (v == null || v === '' ? NOT_GIVEN : (list.includes(v) ? v : OTHER_VALUE));
const typeOf = (c) => (CONCERN_TYPES.includes(c.concern) ? c.concern : OTHER);

/**
 * Rows of "key, one count per concern type, total, awaiting PT, pupils", in the given order.
 * Without `withTypes` (a typed-in Attainment Concern column) the per-type counts are left out.
 */
function byTypeTable(rows, keyOf, order, withTypes = true) {
  const groups = new Map();
  for (const c of rows) {
    const key = keyOf(c);
    let g = groups.get(key);
    if (!g) { g = { key, types: Object.fromEntries(TYPES.map((t) => [t, 0])), total: 0, awaiting: 0, pupils: new Set() }; groups.set(key, g); }
    g.types[typeOf(c)]++;
    g.total++;
    if (c.awaitingPt) g.awaiting++;
    if (c.candidateNumber) g.pupils.add(c.candidateNumber);
  }
  const idx = (k) => { const i = order ? order.indexOf(k) : -1; return i < 0 ? Infinity : i; };
  const list = [...groups.values()].sort((a, b) => (order ? idx(a.key) - idx(b.key) : b.total - a.total) || sortText(a.key, b.key));
  const types = withTypes ? TYPES.filter((t) => list.some((g) => g.types[t])) : [];
  return {
    columns: [...types, 'Total', 'Awaiting PT action', 'Pupils'],
    rows: list.map((g) => [g.key, ...types.map((t) => g.types[t]), g.total, g.awaiting, g.pupils.size]),
  };
}

function countTable(rows, keyOf, order) {
  const counts = new Map();
  for (const c of rows) { const k = keyOf(c); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const idx = (k) => { const i = order.indexOf(k); return i < 0 ? Infinity : i; };
  return {
    columns: ['Concerns'],
    rows: [...counts].sort((a, b) => idx(a[0]) - idx(b[0]) || b[1] - a[1] || sortText(a[0], b[0])).map(([k, n]) => [k, n]),
  };
}

const monthKey = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const monthLabel = (key) => new Date(`${key}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Concerns per calendar month, every month from the first to the last (empty months count 0). */
function byMonth(rows) {
  const counts = new Map();
  let undated = 0;
  for (const c of rows) {
    if (!c.date) { undated++; continue; }
    const k = monthKey(c.date);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const keys = [...counts.keys()].sort();
  const out = [];
  if (keys.length) {
    let [y, m] = keys[0].split('-').map(Number);
    const last = keys.at(-1);
    for (;;) {
      const k = `${y}-${String(m).padStart(2, '0')}`;
      out.push([monthLabel(k), counts.get(k) ?? 0]);
      if (k === last) break;
      m++; if (m > 12) { m = 1; y++; }
    }
  }
  if (undated) out.push(['No date', undated]);
  return { columns: ['Concerns'], rows: out };
}

/**
 * The summary for the concern rows that pass the current filters.
 * @returns {{ headline: { label: string, value: number }[], sections: { id: string, title: string, keyLabel: string, columns: string[], rows: (string|number)[][] }[] }}
 */
export function summaryReport(rows) {
  const head = headline(rows);
  const deptCount = new Map();
  for (const c of rows) {
    if (!c.candidateNumber) continue;
    (deptCount.get(c.candidateNumber) ?? deptCount.set(c.candidateNumber, new Set()).get(c.candidateNumber)).add(c.department);
  }
  const threePlus = [...deptCount.values()].filter((s) => s.size >= 3).length;
  const departmentOrder = [...new Set(rows.map((c) => c.department))];
  const levels = [...LEVEL_ORDER, OTHER_VALUE, NOT_GIVEN];
  const typed = concernsAreFixedList(rows);
  const andType = typed ? ' and type' : '';

  return {
    headline: [
      { label: 'Concerns', value: head.concerns },
      { label: 'Pupils', value: head.pupils },
      { label: 'Pupils with concerns in more than one department', value: head.multiDepartmentPupils },
      { label: 'Pupils with concerns in three or more departments', value: threePlus },
      { label: 'Concerns awaiting PT action', value: head.awaitingPt },
    ],
    sections: [
      { id: 'departments', title: `Concerns by department${andType}`, keyLabel: 'Department', ...byTypeTable(rows, (c) => c.department, departmentOrder, typed) },
      { id: 'themes', title: 'Concern themes (a concern can mention more than one)', keyLabel: 'Theme', columns: ['Concerns'], rows: countThemes(rows).map((t) => [t.key, t.total]) },
      { id: 'subjects', title: `Concerns by subject${andType}`, keyLabel: 'Subject', ...byTypeTable(rows, (c) => c.subject || NOT_GIVEN, null, typed) },
      { id: 'levels', title: `Concerns by level${andType}`, keyLabel: 'Level', ...byTypeTable(rows, (c) => known(LEVEL_ORDER, c.level), levels, typed) },
      { id: 'months', title: 'Concerns by month', keyLabel: 'Month', ...byMonth(rows) },
      { id: 'teacher-action', title: 'Teacher action', keyLabel: 'Teacher action', ...countTable(rows, (c) => known(TEACHER_ACTION_ORDER, c.teacherAction), [...TEACHER_ACTION_ORDER, OTHER_VALUE, NOT_GIVEN]) },
      { id: 'pt-action', title: 'PT action', keyLabel: 'PT action', ...countTable(rows, (c) => (c.awaitingPt ? AWAITING_PT : known(CATEGORIES.ptAction, c.ptAction)), [...PT_ACTION_ORDER, OTHER_VALUE]) },
    ],
  };
}
