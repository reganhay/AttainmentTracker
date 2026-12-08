/**
 * Counts for the dashboard charts and tables (PLAN.md, Stage 4).
 */
import { AWAITING_PT, LEVEL_ORDER } from '../model/concerns.js';
import { CATEGORIES } from '../ingest/values.js';
import { buildPupilIndex } from '../model/pupils.js';

const DAY = 86400000;
const sortText = (a, b) => a.localeCompare(b, 'en-GB');

/** Concern types in their fixed colour order; anything else is folded into "Other". */
export const CONCERN_TYPES = CATEGORIES.concern;
export const OTHER = 'Other';
export const concernGroup = (c) => (CONCERN_TYPES.includes(c.concern) ? c.concern : OTHER);

/** Headline numbers for the overview tiles. */
export function headline(concerns) {
  const pupils = buildPupilIndex(concerns);
  const ps = [...pupils.values()];
  return {
    concerns: concerns.length,
    pupils: ps.length,
    multiDepartmentPupils: ps.filter((p) => p.departments.length > 1).length,
    awaitingPt: concerns.filter((c) => c.awaitingPt).length,
  };
}

/** Monday of the week a date is in (UTC). */
export function weekStart(d) {
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - day * DAY);
}

/**
 * Concerns per week, every week from the first to the last included (empty weeks count 0).
 * @returns {{ week: Date, count: number }[]}
 */
export function concernsPerWeek(concerns) {
  const counts = new Map();
  for (const c of concerns) {
    if (!c.date) continue;
    const w = weekStart(c.date).getTime();
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  if (!counts.size) return [];
  const keys = [...counts.keys()];
  const out = [];
  for (let w = Math.min(...keys); w <= Math.max(...keys); w += 7 * DAY) out.push({ week: new Date(w), count: counts.get(w) ?? 0 });
  return out;
}

/**
 * Counts by one field, split by concern type.
 * @param {(c) => string|null} keyOf
 * @param {{ order?: string[]|'count'|'level', blank?: string }} [opts]
 * @returns {{ key: string, total: number, parts: Record<string, number> }[]}
 */
export function byFieldAndType(concerns, keyOf, { order = 'count', blank = 'Not given' } = {}) {
  const rows = new Map();
  for (const c of concerns) {
    const key = keyOf(c) ?? blank;
    let r = rows.get(key);
    if (!r) { r = { key, total: 0, parts: {} }; rows.set(key, r); }
    r.total++;
    const g = concernGroup(c);
    r.parts[g] = (r.parts[g] ?? 0) + 1;
  }
  const list = [...rows.values()];
  if (Array.isArray(order)) {
    const idx = (k) => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
    return list.sort((a, b) => idx(a.key) - idx(b.key) || sortText(a.key, b.key));
  }
  if (order === 'level') {
    const idx = (k) => { const i = LEVEL_ORDER.indexOf(k); return i < 0 ? LEVEL_ORDER.length : i; };
    return list.sort((a, b) => idx(a.key) - idx(b.key) || sortText(a.key, b.key));
  }
  return list.sort((a, b) => b.total - a.total || sortText(a.key, b.key));
}

/** Simple counts by one field, most first (fixed order if given). */
export function countBy(concerns, keyOf, { order = null, blank = 'Not given' } = {}) {
  const counts = new Map();
  for (const c of concerns) {
    const k = keyOf(c) ?? blank;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const list = [...counts].map(([key, count]) => ({ key, count }));
  if (order) {
    const idx = (k) => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
    return list.sort((a, b) => idx(a.key) - idx(b.key) || b.count - a.count || sortText(a.key, b.key));
  }
  return list.sort((a, b) => b.count - a.count || sortText(a.key, b.key));
}

export const TEACHER_ACTION_ORDER = CATEGORIES.teacherAction;
export const PT_ACTION_ORDER = [...CATEGORIES.ptAction, AWAITING_PT];

/**
 * The pupil list for the current filters.
 * A pupil has "repeat concerns" when two or more concerns are in the same
 * subject, or a concern is marked Previous Concern = Yes.
 */
export function pupilRows(concerns) {
  const pupils = buildPupilIndex(concerns);
  const byPupilSubject = new Map();
  const previous = new Set();
  for (const c of concerns) {
    if (!c.candidateNumber) continue;
    const k = `${c.candidateNumber}\u0000${c.subject ?? ''}`;
    byPupilSubject.set(k, (byPupilSubject.get(k) ?? 0) + 1);
    if (c.previousConcern === 'Yes') previous.add(c.candidateNumber);
  }
  const repeat = new Set([...byPupilSubject].filter(([, n]) => n > 1).map(([k]) => k.split('\u0000')[0]));
  return [...pupils.values()].map((p) => ({
    ...p,
    repeat: repeat.has(p.candidateNumber) || previous.has(p.candidateNumber),
    threePlus: p.departments.length >= 3,
  })).sort((a, b) => b.concernCount - a.concernCount || b.departments.length - a.departments.length
    || sortText(`${a.surname ?? ''} ${a.knownAs ?? ''}`, `${b.surname ?? ''} ${b.knownAs ?? ''}`));
}

/** Concerns with no PT Action, oldest first, with days waiting. */
export function followUpRows(concerns, today) {
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return concerns.filter((c) => c.awaitingPt)
    .map((c) => ({ ...c, daysWaiting: c.date ? Math.max(0, Math.round((t - c.date.getTime()) / DAY)) : null }))
    .sort((a, b) => (a.date ? a.date.getTime() : Infinity) - (b.date ? b.date.getTime() : Infinity)
      || a.department.localeCompare(b.department) || a.excelRow - b.excelRow);
}

/** Every concern for one pupil across all departments, oldest first (undated last). */
export function pupilTimeline(concerns, candidateNumber) {
  return concerns.filter((c) => c.candidateNumber === candidateNumber)
    .sort((a, b) => (a.date ? a.date.getTime() : Infinity) - (b.date ? b.date.getTime() : Infinity)
      || a.department.localeCompare(b.department) || a.excelRow - b.excelRow);
}

const SEARCH_FIELDS = ['department', 'candidateNumber', 'subject', 'level', 'teacher', 'concern', 'teacherAction', 'ptActionLabel'];
// Lower-case search text for each row, made once per row and mode (in memory only).
const haystacks = new WeakMap();
function haystack(c, includeNames, includeNotes) {
  const mode = (includeNames ? 1 : 0) + (includeNotes ? 2 : 0);
  let cached = haystacks.get(c);
  if (!cached) { cached = []; haystacks.set(c, cached); }
  if (cached[mode] == null) {
    const fields = [...SEARCH_FIELDS];
    if (includeNames) fields.push('knownAs', 'surname');
    if (includeNotes) fields.push('teacherNotes', 'ptNotes');
    // \u0000 between fields, so a search can't match across two of them.
    cached[mode] = fields.map((f) => (c[f] == null ? '' : String(c[f]).toLowerCase())).join('\u0000');
  }
  return cached[mode];
}

/** Free-text search over the visible fields of a concern row. */
export function searchConcerns(rows, query, { includeNames = true, includeNotes = true } = {}) {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((c) => haystack(c, includeNames, includeNotes).includes(q));
}

/** Sort rows by a column; dates and level use their real order. */
export function sortRows(rows, key, dir = 'asc') {
  const sign = dir === 'desc' ? -1 : 1;
  const val = (c) => {
    if (key === 'date') return c.date ? c.date.getTime() : null;
    if (key === 'level') return c.levelRank ?? (c.level ? 99 : null);
    return c[key];
  };
  return [...rows].sort((a, b) => {
    const x = val(a); const y = val(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1; // blanks last either way
    if (y == null) return -1;
    const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en-GB', { numeric: true });
    return r * sign || a.id.localeCompare(b.id);
  });
}

/**
 * One row per department for "Departments at a glance": concerns, pupils,
 * concerns awaiting PT action, and how long the oldest of those has waited.
 * Departments keep the order they first appear in (sheet order).
 * @returns {{ department: string, concerns: number, pupils: number, awaiting: number, oldestWaitingDays: number|null }[]}
 */
export function departmentGlance(concerns, today) {
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const rows = new Map();
  for (const c of concerns) {
    let r = rows.get(c.department);
    if (!r) { r = { department: c.department, concerns: 0, pupils: new Set(), awaiting: 0, oldest: null }; rows.set(c.department, r); }
    r.concerns++;
    if (c.candidateNumber) r.pupils.add(c.candidateNumber);
    if (c.awaitingPt) {
      r.awaiting++;
      if (c.date && (r.oldest == null || c.date.getTime() < r.oldest)) r.oldest = c.date.getTime();
    }
  }
  return [...rows.values()].map((r) => ({
    department: r.department, concerns: r.concerns, pupils: r.pupils.size, awaiting: r.awaiting,
    oldestWaitingDays: r.oldest == null ? null : Math.max(0, Math.round((t - r.oldest) / DAY)),
  }));
}

/**
 * How long a concern has waited for PT action, in bands (most urgent first).
 * Under 2 weeks, 2 to 4 weeks, 4 weeks or more; undated concerns can't be placed.
 */
export const WAIT_BANDS = [
  { id: 'old', label: '4 weeks or more', short: '4+ weeks', min: 28 },
  { id: 'mid', label: '2 to 4 weeks', short: '2–4 weeks', min: 14 },
  { id: 'new', label: 'Under 2 weeks', short: 'Under 2 weeks', min: 0 },
  { id: 'nodate', label: 'No date', short: 'No date', min: null },
];
export function waitBand(days) {
  if (days == null) return 'nodate';
  return WAIT_BANDS.find((b) => b.min != null && days >= b.min).id;
}

/**
 * Follow-up rows grouped by department, the department with the longest wait first.
 * @returns {{ department: string, rows: object[], oldestDays: number|null, bands: Record<string, number> }[]}
 */
export function followUpGroups(rows) {
  const groups = new Map();
  for (const c of rows) {
    let g = groups.get(c.department);
    if (!g) { g = { department: c.department, rows: [], oldestDays: null, bands: {} }; groups.set(c.department, g); }
    g.rows.push(c);
    if (c.daysWaiting != null && (g.oldestDays == null || c.daysWaiting > g.oldestDays)) g.oldestDays = c.daysWaiting;
    const b = waitBand(c.daysWaiting);
    g.bands[b] = (g.bands[b] ?? 0) + 1;
  }
  return [...groups.values()].sort((a, b) => (b.oldestDays ?? -1) - (a.oldestDays ?? -1) || b.rows.length - a.rows.length
    || a.department.localeCompare(b.department));
}

/** Every concern logged by one teacher, grouped by pupil (most concerns first). */
export function teacherSummary(concerns, teacher) {
  const mine = concerns.filter((c) => (c.teacher ?? 'Not given') === teacher)
    .sort((a, b) => (a.date ? a.date.getTime() : Infinity) - (b.date ? b.date.getTime() : Infinity) || a.excelRow - b.excelRow);
  const byPupil = new Map();
  for (const c of mine) {
    const k = c.candidateNumber ?? '';
    if (!byPupil.has(k)) byPupil.set(k, []);
    byPupil.get(k).push(c);
  }
  const pupils = [...byPupil].map(([candidateNumber, rows]) => ({ candidateNumber, rows, first: rows[0] }))
    .sort((a, b) => b.rows.length - a.rows.length
      || sortText(`${a.first.surname ?? ''} ${a.first.knownAs ?? ''}`, `${b.first.surname ?? ''} ${b.first.knownAs ?? ''}`));
  return { concerns: mine, pupils };
}

/** Sort pupil rows by a column of the Pupils table. */
export function sortPupils(list, key, dir) {
  const sign = dir === 'asc' ? 1 : -1;
  const val = {
    name: (p) => `${p.surname ?? ''} ${p.knownAs ?? ''}`.trim().toLowerCase(),
    concerns: (p) => p.concernCount,
    departments: (p) => p.departments.length,
    awaiting: (p) => p.awaitingPt,
    latest: (p) => (p.lastDate ? p.lastDate.getTime() : null),
  }[key] ?? ((p) => p.concernCount);
  return [...list].sort((a, b) => {
    const x = val(a); const y = val(b);
    if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1;
    const r = typeof x === 'number' ? x - y : x.localeCompare(y, 'en-GB');
    return r * sign || b.concernCount - a.concernCount || a.candidateNumber.localeCompare(b.candidateNumber);
  });
}
