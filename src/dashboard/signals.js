/**
 * Signals that a department (one PT) may need support, for the DHT's view
 * (Overview, department pages and theme pages):
 *
 * - Follow-up backlog: concerns with no PT action yet, by how long they have waited;
 * - Volume: concerns and pupils compared with the other departments, and the
 *   change over the last 4 weeks against the 4 weeks before;
 * - Escalation: concerns referred to Guidance or marked "All supports
 *   exhausted", and repeat concerns;
 * - Theme mix: which concern themes dominate.
 *
 * The workbook holds no class sizes or staff numbers, so "against size" means
 * against the other departments. Every flag is worded so it can be read
 * without colour, and the rule behind it is shown on screen (SIGNAL_RULES).
 * Counts only: no names, candidate numbers or notes.
 */
import { waitBand, weekStart } from './aggregate.js';
import { countThemes, THEME_ORDER } from './themes.js';

const DAY = 86400000;
const WEEK = 7 * DAY;
export const TREND_WEEKS = 4;
export const SPARK_WEEKS = 8;

export const REFERRED = 'Referred to Guidance';
export const EXHAUSTED = 'All supports exhausted';
export const isEscalated = (c) => c.teacherAction === REFERRED || c.ptAction === EXHAUSTED;

const utcDay = (d) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/**
 * The end of the "recent weeks" window: today, or the latest concern date if
 * the log stops earlier (so an older workbook still shows a trend).
 * @returns {Date|null}
 */
export function trendEnd(concerns, today) {
  let latest = null;
  for (const c of concerns) if (c.date && (latest == null || c.date.getTime() > latest)) latest = c.date.getTime();
  if (latest == null) return null;
  return new Date(Math.min(utcDay(today), latest));
}

/**
 * Ids of repeat concerns: marked Previous Concern = Yes, or a second (or later)
 * concern about the same pupil in the same subject.
 */
export function repeatIds(concerns) {
  const sorted = [...concerns].sort((a, b) => (a.date ? a.date.getTime() : Infinity) - (b.date ? b.date.getTime() : Infinity) || a.excelRow - b.excelRow);
  const seen = new Set();
  const out = new Set();
  for (const c of sorted) {
    const k = `${c.candidateNumber}\u0000${c.subject ?? ''}`;
    if (c.previousConcern === 'Yes' || seen.has(k)) out.add(c.id);
    seen.add(k);
  }
  return out;
}

const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);

/**
 * Signals for each group (a department or a theme).
 * @param {object[]} concerns
 * @param {(c) => string[]} keysOf the groups a concern belongs to (a concern can have several themes)
 * @param {{ today: Date, order?: string[] }} o
 */
export function groupSignals(concerns, keysOf, { today, order = null }) {
  const end = trendEnd(concerns, today);
  const t = utcDay(today);
  const recentFrom = end ? end.getTime() - (TREND_WEEKS * WEEK - DAY) : null;
  const previousFrom = end ? recentFrom - TREND_WEEKS * WEEK : null;
  const lastWeek = end ? weekStart(end).getTime() : null;
  const firstSpark = end ? lastWeek - (SPARK_WEEKS - 1) * WEEK : null;
  const repeats = repeatIds(concerns);

  const groups = new Map();
  const get = (key) => {
    let g = groups.get(key);
    if (!g) {
      g = {
        key, rows: [], pupils: new Set(), teachers: new Set(), awaiting: 0, bands: { old: 0, mid: 0, new: 0, nodate: 0 }, oldestDays: null,
        referred: 0, exhausted: 0, escalated: 0, repeat: 0, recent: 0, previous: 0, weeks: Array(SPARK_WEEKS).fill(0), depts: new Map(),
      };
      groups.set(key, g);
    }
    return g;
  };
  for (const c of concerns) {
    for (const key of keysOf(c)) {
      const g = get(key);
      g.rows.push(c);
      if (c.candidateNumber) g.pupils.add(c.candidateNumber);
      g.depts.set(c.department, (g.depts.get(c.department) ?? 0) + 1);
      if (c.teacher) g.teachers.add(c.teacher);
      if (c.awaitingPt) {
        g.awaiting++;
        const days = c.date ? Math.max(0, Math.round((t - c.date.getTime()) / DAY)) : null;
        g.bands[waitBand(days)]++; // WAIT_BANDS: 4+ weeks, 2–4 weeks, under 2 weeks, no date
        if (days != null && (g.oldestDays == null || days > g.oldestDays)) g.oldestDays = days;
      }
      if (c.teacherAction === REFERRED) g.referred++;
      if (c.ptAction === EXHAUSTED) g.exhausted++;
      if (isEscalated(c)) g.escalated++;
      if (repeats.has(c.id)) g.repeat++;
      if (c.date && end) {
        const d = c.date.getTime();
        if (d >= recentFrom && d <= end.getTime()) g.recent++;
        else if (d >= previousFrom && d < recentFrom) g.previous++;
        const w = (weekStart(c.date).getTime() - firstSpark) / WEEK;
        if (w >= 0 && w < SPARK_WEEKS) g.weeks[w]++;
      }
    }
  }
  let list = [...groups.values()].map((g) => ({
    key: g.key, concerns: g.rows.length, pupils: g.pupils.size, teachers: g.teachers.size, awaiting: g.awaiting, bands: g.bands,
    oldestDays: g.oldestDays, referred: g.referred, exhausted: g.exhausted, escalated: g.escalated, escalatedPct: pct(g.escalated, g.rows.length),
    repeat: g.repeat, repeatPct: pct(g.repeat, g.rows.length), recent: g.recent, previous: g.previous, weeks: g.weeks,
    themes: countThemes(g.rows).map((x) => ({ ...x, pct: pct(x.total, g.rows.length) })),
    departments: [...g.depts].map(([key, total]) => ({ key, total })).sort((a, b) => b.total - a.total || a.key.localeCompare(b.key)),
  }));
  if (order) list = list.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return {
    groups: list,
    window: end ? { end, recentFrom: new Date(recentFrom), previousFrom: new Date(previousFrom), sparkFrom: new Date(firstSpark) } : null,
    school: { concerns: concerns.length, escalated: concerns.filter(isEscalated).length, escalatedPct: pct(concerns.filter(isEscalated).length, concerns.length) },
  };
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The rules behind each flag, in words (shown on screen). */
export const SIGNAL_RULES = [
  { id: 'backlog', label: 'Waiting 4+ weeks', rule: 'any concern has waited 4 weeks or more for a PT action' },
  { id: 'volume', label: 'More concerns than most', rule: 'at least 1.5 times the middle department\'s number of concerns (with 3 or more departments)' },
  { id: 'rising', label: 'Rising', rule: `at least 5 more concerns in the last ${TREND_WEEKS} weeks than the ${TREND_WEEKS} before, and at least half as many again` },
  { id: 'escalation', label: 'Escalating', rule: 'at least 3 concerns referred to Guidance or with all supports exhausted, and a share at least 1.5 times the whole school\'s' },
];

/**
 * Add `flags` to each department's signals: what stands out compared with the
 * other departments. Each flag is { id, text }.
 */
export function addFlags({ groups, school }) {
  const mid = median(groups.map((g) => g.concerns));
  return groups.map((g) => {
    const flags = [];
    if (g.bands.old) flags.push({ id: 'backlog', text: `${g.bands.old} waiting 4+ weeks for PT action` });
    if (groups.length >= 3 && g.concerns >= 5 && g.concerns >= 1.5 * mid) flags.push({ id: 'volume', text: `More concerns than most departments (${g.concerns}; middle ${Math.round(mid)})` });
    if (g.recent - g.previous >= 5 && g.recent >= 1.5 * g.previous) flags.push({ id: 'rising', text: `Rising: ${g.recent} in the last ${TREND_WEEKS} weeks, ${g.previous} in the ${TREND_WEEKS} before` });
    if (g.escalated >= 3 && school.escalatedPct > 0 && g.escalatedPct >= 1.5 * school.escalatedPct) {
      flags.push({ id: 'escalation', text: `${g.escalatedPct}% escalated (whole school ${school.escalatedPct}%)` });
    }
    return { ...g, flags };
  });
}

/** Sort orders for the department cards. */
export const DEPT_SORTS = [
  { id: 'signals', label: 'Most signals first' },
  { id: 'wait', label: 'Longest wait first' },
  { id: 'concerns', label: 'Most concerns first' },
  { id: 'sheet', label: 'Sheet order' },
];

export function sortDepartments(list, by) {
  const sheet = (a, b) => list.indexOf(a) - list.indexOf(b);
  const cmp = {
    signals: (a, b) => b.flags.length - a.flags.length || b.bands.old - a.bands.old || (b.oldestDays ?? -1) - (a.oldestDays ?? -1) || sheet(a, b),
    wait: (a, b) => (b.oldestDays ?? -1) - (a.oldestDays ?? -1) || b.awaiting - a.awaiting || sheet(a, b),
    concerns: (a, b) => b.concerns - a.concerns || sheet(a, b),
    sheet,
  }[by] ?? sheet;
  return [...list].sort(cmp);
}

/** Themes in theme order, leaving out themes with no concerns. */
export const themeKeys = (c) => c.themes ?? [];
export const THEME_SORT = THEME_ORDER;
