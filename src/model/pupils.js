/**
 * The pupil index: concerns linked across departments by Candidate Number
 * (PLAN.md, Stage 3).
 */

const byCount = (a, b) => b.count - a.count || a.first - b.first;
const sortText = (a, b) => a.localeCompare(b, 'en-GB');

/**
 * @param {ReturnType<import('./concerns.js').normaliseRow>[]} concerns
 * @returns {Map<string, Pupil>} candidate number -> pupil, in order of first appearance.
 *   Rows with no usable candidate number cannot be linked and are left out.
 *
 * @typedef {{
 *   candidateNumber: string, knownAs: string|null, surname: string|null,
 *   names: { knownAs: string|null, surname: string|null, count: number }[],
 *   departments: string[], subjects: string[], concernCount: number,
 *   concernsByDepartment: Record<string, number>, concernTypes: Record<string, number>,
 *   awaitingPt: number, firstDate: Date|null, lastDate: Date|null, rowIds: string[],
 * }} Pupil
 */
export function buildPupilIndex(concerns) {
  const work = new Map();
  concerns.forEach((c, order) => {
    if (!c.candidateNumber) return;
    let p = work.get(c.candidateNumber);
    if (!p) {
      p = { candidateNumber: c.candidateNumber, names: new Map(), departments: new Map(), subjects: new Set(), concernTypes: {}, awaitingPt: 0, firstDate: null, lastDate: null, rowIds: [] };
      work.set(c.candidateNumber, p);
    }
    const nameKey = `${(c.knownAs ?? '').toLowerCase()}\u0000${(c.surname ?? '').toLowerCase()}`;
    const n = p.names.get(nameKey) ?? { knownAs: c.knownAs, surname: c.surname, count: 0, first: order };
    n.count++;
    p.names.set(nameKey, n);
    p.departments.set(c.department, (p.departments.get(c.department) ?? 0) + 1);
    if (c.subject) p.subjects.add(c.subject);
    if (c.concern) p.concernTypes[c.concern] = (p.concernTypes[c.concern] ?? 0) + 1;
    if (c.awaitingPt) p.awaitingPt++;
    if (c.date) {
      if (!p.firstDate || c.date < p.firstDate) p.firstDate = c.date;
      if (!p.lastDate || c.date > p.lastDate) p.lastDate = c.date;
    }
    p.rowIds.push(c.id);
  });

  const out = new Map();
  for (const [cn, p] of work) {
    // Names that differ only in case count as the same; blank names are ignored when another exists.
    const names = [...p.names.values()].sort(byCount);
    const shown = names.find((x) => x.knownAs || x.surname) ?? names[0];
    out.set(cn, {
      candidateNumber: cn,
      knownAs: shown.knownAs,
      surname: shown.surname,
      names: names.map(({ knownAs, surname, count }) => ({ knownAs, surname, count })),
      departments: [...p.departments.keys()].sort(sortText),
      subjects: [...p.subjects].sort(sortText),
      concernCount: p.rowIds.length,
      concernsByDepartment: Object.fromEntries(p.departments),
      concernTypes: p.concernTypes,
      awaitingPt: p.awaitingPt,
      firstDate: p.firstDate,
      lastDate: p.lastDate,
      rowIds: p.rowIds,
    });
  }
  return out;
}
