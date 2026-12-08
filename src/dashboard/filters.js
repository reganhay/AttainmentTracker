/**
 * Global dashboard filters (PLAN.md, Stage 4). Pure functions over the
 * in-memory concern rows: nothing is stored or sent anywhere.
 */
import { LEVEL_ORDER } from '../model/concerns.js';
import { THEME_ORDER } from './themes.js';
import { CATEGORIES } from '../ingest/values.js';
import { AWAITING_PT } from '../model/concerns.js';

/** Filters in the order they appear in the filter bar (date range first). */
export const FILTER_KEYS = ['department', 'subject', 'level', 'teacher', 'theme', 'previousConcern', 'teacherAction', 'ptActionLabel'];
export const FILTER_LABELS = {
  department: 'Department', subject: 'Subject', level: 'Level', teacher: 'Teacher',
  theme: 'Concern theme', previousConcern: 'Previous concern', teacherAction: 'Teacher action', ptActionLabel: 'PT action',
};
/** Filters always on screen; the rest sit under "More filters". */
export const PRIMARY_FILTERS = ['department', 'subject', 'teacher'];

export const emptyFilters = () => ({
  from: '', to: '', department: '', subject: '', level: '', teacher: '', theme: '', previousConcern: '', teacherAction: '', ptActionLabel: '',
});

/** yyyy-mm-dd for a UTC date (the model keeps dates at UTC midnight). */
export const isoDay = (d) => d.toISOString().slice(0, 10);
const DAY = 86400000;

/** Presets for the date range, relative to `today`. */
export const DATE_PRESETS = [
  { id: 'all', label: 'All dates' },
  { id: '7', label: 'Last 7 days', days: 7 },
  { id: '30', label: 'Last 30 days', days: 30 },
  { id: '90', label: 'Last 90 days', days: 90 },
  { id: 'session', label: 'This session' },
];

/** The from/to pair for a preset. */
export function presetRange(id, today, session) {
  const p = DATE_PRESETS.find((x) => x.id === id);
  if (!p || id === 'all') return { from: '', to: '' };
  if (id === 'session') return session ? { from: isoDay(session.start), to: isoDay(session.end) } : { from: '', to: '' };
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  return { from: isoDay(new Date(end.getTime() - (p.days - 1) * DAY)), to: isoDay(end) };
}

/** The preset that matches a from/to pair, or 'custom'. */
export function matchingPreset(filters, today, session) {
  for (const p of DATE_PRESETS) {
    const r = presetRange(p.id, today, session);
    if (r.from === filters.from && r.to === filters.to) return p.id;
  }
  return 'custom';
}

function matches(c, f, skip) {
  for (const k of FILTER_KEYS) {
    if (k === skip || !f[k]) continue;
    if (k === 'theme') { if (!c.themes?.includes(f.theme)) return false; continue; } // a concern can have several themes
    if ((c[k] ?? '') !== f[k]) return false;
  }
  if (f.from || f.to) {
    if (!c.date) return false;
    const day = isoDay(c.date);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
  }
  return true;
}

/** Concern rows that pass every filter. */
export const applyFilters = (concerns, filters) => concerns.filter((c) => matches(c, filters));

const sortText = (a, b) => a.localeCompare(b, 'en-GB');
const levelSort = (a, b) => {
  const ra = LEVEL_ORDER.indexOf(a); const rb = LEVEL_ORDER.indexOf(b);
  return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb) || sortText(a, b);
};

/**
 * Choices for each drop-down, with counts. Each list is worked out with the
 * other filters applied (so choosing Technologies narrows Subject to its
 * subjects), and the current choice always stays in its list.
 */
export function filterOptions(concerns, filters) {
  const out = {};
  for (const key of FILTER_KEYS) {
    const counts = new Map();
    for (const c of concerns) {
      if (!matches(c, filters, key)) continue;
      for (const v of key === 'theme' ? (c.themes ?? []) : [c[key]]) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    if (filters[key] && !counts.has(filters[key])) counts.set(filters[key], 0);
    const themeSort = (a, b) => THEME_ORDER.indexOf(a) - THEME_ORDER.indexOf(b);
    const fixed = { teacherAction: CATEGORIES.teacherAction, ptActionLabel: [...CATEGORIES.ptAction, AWAITING_PT] }[key];
    const fixedSort = (a, b) => { const i = (v) => { const n = fixed.indexOf(v); return n < 0 ? fixed.length : n; }; return i(a) - i(b) || sortText(a, b); };
    const sorter = key === 'level' ? levelSort : key === 'theme' ? themeSort : key === 'department' ? () => 0 : fixed ? fixedSort : sortText;
    const values = [...counts.keys()].sort(sorter);
    out[key] = values.map((value) => ({ value, count: counts.get(value) }));
  }
  // Departments stay in sheet order.
  const order = [...new Set(concerns.map((c) => c.department))];
  out.department.sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value));
  return out;
}

/** Short description of the active filters, e.g. "Department: Languages; Level: N5". */
export function describeFilters(f) {
  const parts = FILTER_KEYS.filter((k) => f[k]).map((k) => `${FILTER_LABELS[k]}: ${f[k]}`);
  if (f.from || f.to) parts.unshift(`Dates: ${f.from || 'start'} to ${f.to || 'end'}`);
  return parts.join('; ');
}

export const hasFilters = (f) => Object.values(f).some(Boolean);
