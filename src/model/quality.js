/**
 * Data-quality flags for the combined data (PLAN.md, Stage 3):
 * the same candidate number with different names, duplicate rows, dates
 * outside the school session, and rows that cannot be linked to a pupil.
 *
 * Flags point at rows by id (sheet and Excel row). The on-screen summary
 * shows sheet names, row numbers and counts only.
 */
import { CONTENT_FIELDS } from './concerns.js';

const DAY = 86400000;

/** The school session a date falls in, named by its start year (1 Aug – 31 Jul). */
export const sessionStartYear = (d) => (d.getUTCMonth() >= 7 ? d.getUTCFullYear() : d.getUTCFullYear() - 1);

/**
 * The session most of the dates fall in.
 * @returns {{ startYear: number, start: Date, end: Date, label: string } | null}
 */
export function inferSession(concerns) {
  const counts = new Map();
  for (const c of concerns) if (c.date) counts.set(sessionStartYear(c.date), (counts.get(sessionStartYear(c.date)) ?? 0) + 1);
  if (!counts.size) return null;
  const [startYear] = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
  return sessionFor(startYear);
}

export function sessionFor(startYear) {
  return {
    startYear,
    start: new Date(Date.UTC(startYear, 7, 1)),
    end: new Date(Date.UTC(startYear + 1, 6, 31)),
    label: `${startYear}–${String((startYear + 1) % 100).padStart(2, '0')}`,
  };
}

const contentKey = (c) => JSON.stringify(CONTENT_FIELDS.map((k) => {
  const v = c[k];
  return v instanceof Date ? v.getTime() : v;
}));

/**
 * @param {ReturnType<import('./concerns.js').normaliseRow>[]} concerns
 * @param {Map<string, import('./pupils.js').Pupil>} pupils
 * @param {{ session?: ReturnType<typeof sessionFor>|null, today?: Date }} [opts]
 */
export function qualityFlags(concerns, pupils, { session = inferSession(concerns), today = null } = {}) {
  // Same candidate number, different names.
  const nameMismatches = [...pupils.values()]
    .filter((p) => p.names.length > 1)
    .map((p) => ({ candidateNumber: p.candidateNumber, variants: p.names.length, rowIds: p.rowIds }));

  // Exact duplicate rows: every column the same. The first copy is kept as the
  // original; the others are listed as duplicates of it. None are removed.
  const firstSeen = new Map();
  const duplicates = [];
  for (const c of concerns) {
    const key = contentKey(c);
    const original = firstSeen.get(key);
    if (original) duplicates.push({ id: c.id, duplicateOf: original.id });
    else firstSeen.set(key, c);
  }

  // Dates outside the session (and, if today is given, dates in the future).
  const outsideSession = [];
  const future = [];
  for (const c of concerns) {
    if (!c.date) continue;
    if (session && (c.date < session.start || c.date.getTime() >= session.end.getTime() + DAY)) outsideSession.push(c.id);
    if (today && c.date.getTime() > today.getTime()) future.push(c.id);
  }

  return {
    session,
    nameMismatches,
    duplicates,
    outsideSession,
    future,
    unlinked: concerns.filter((c) => !c.candidateNumber).map((c) => c.id), // buildModel replaces this with the rows left out
    missingDates: concerns.filter((c) => c.dateIssue).map((c) => c.id),
  };
}
