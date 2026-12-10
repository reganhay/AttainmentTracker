/**
 * Which sheets are departments (one PT per department).
 *
 * Only sheets named after one of these departments are ticked when a workbook
 * opens. Any other sheet (a template, a copy, a lookup list) starts unticked,
 * even if it has the attainment-log header row; it can still be ticked by hand.
 *
 * TO CHANGE THE LIST, edit DEPARTMENTS below. `also` lists other names a sheet
 * might use for the same department. Matching is forgiving: capitals, extra
 * spaces and punctuation are ignored, "&" and "and" are the same, and a plural
 * matches the singular (Science / Sciences, Maths / Math, Technology / Technologies).
 */
export const DEPARTMENTS = [
  { name: 'Health & Wellbeing', also: ['HWB'] },
  { name: 'Expressive Arts', also: [] },
  { name: 'Humanities', also: [] },
  { name: 'Languages', also: [] },
  { name: 'Technologies', also: [] },
  { name: 'Science', also: [] },
  { name: 'Maths', also: ['Mathematics'] },
];

/** "Health and Well-being " -> "healthandwellbeing"; "Sciences" -> "science". */
export function departmentKey(name) {
  return String(name ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .join('');
}

const BY_KEY = new Map(DEPARTMENTS.flatMap((d) => [d.name, ...d.also].map((n) => [departmentKey(n), d.name])));

/** The department a sheet name stands for (its name in DEPARTMENTS), or null. */
export function matchDepartment(sheetName) {
  const key = departmentKey(sheetName);
  return key ? BY_KEY.get(key) ?? null : null;
}

export const isDepartmentName = (sheetName) => matchDepartment(sheetName) != null;
