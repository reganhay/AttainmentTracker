/**
 * Reading individual cell values: candidate numbers, dates and categories.
 * Shared by validation (Stage 2) and the data model (Stage 3).
 */

// ---- Candidate numbers ------------------------------------------------------

export const CANDIDATE_DIGITS = 9;

/**
 * Normalise a Candidate Number cell to 9-digit text.
 * @returns {{ value: string|null, issue: null|'number'|'padded'|'missing'|'invalid' }}
 *   issue 'number': stored as a number but complete (read as text, fine);
 *   'padded': stored as a number that lost its leading zero(s), restored;
 *   'missing': blank; 'invalid': not a 9-digit number.
 */
export function normaliseCandidateNumber(v) {
  if (v == null || (typeof v === 'string' && v.trim() === '')) return { value: null, issue: 'missing' };
  if (typeof v === 'number') {
    if (!Number.isInteger(v) || v < 0) return { value: null, issue: 'invalid' };
    const s = String(v);
    if (s.length === CANDIDATE_DIGITS) return { value: s, issue: 'number' };
    if (s.length < CANDIDATE_DIGITS && s.length >= CANDIDATE_DIGITS - 2) {
      return { value: s.padStart(CANDIDATE_DIGITS, '0'), issue: 'padded' };
    }
    return { value: null, issue: 'invalid' };
  }
  const s = String(v).replace(/\s+/g, '');
  if (new RegExp(`^\\d{${CANDIDATE_DIGITS}}$`).test(s)) return { value: s, issue: null };
  return { value: null, issue: 'invalid' };
}

// ---- Dates ------------------------------------------------------------------

const DAY = 86400000;
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

function utcDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null;
}

/**
 * Read a date cell. Real dates come from Excel as Date objects; people also
 * type dates as text (UK order, dd/mm/yyyy) and some cells hold the raw
 * Excel serial number.
 * @returns {{ date: Date, kind: 'date'|'text'|'serial' } | null} null if blank or not understood
 */
export function parseDateCell(v) {
  const r = parseAnyDate(v);
  return r && plausibleDate(r.date) ? r : null;
}

/** Years a concern can be dated in. A typo such as 15/09/206 is outside them, so it is flagged, not charted. */
export const MIN_YEAR = 2000;
export const MAX_YEAR = 2099;
const plausibleDate = (d) => d.getUTCFullYear() >= MIN_YEAR && d.getUTCFullYear() <= MAX_YEAR;

function parseAnyDate(v) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : { date: v, kind: 'date' };
  if (typeof v === 'number') {
    if (v >= 20000 && v <= 80000) return { date: new Date(EXCEL_EPOCH + Math.floor(v) * DAY), kind: 'serial' };
    return null;
  }
  if (typeof v !== 'string') return null;
  const s = v.trim();
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = utcDate(y, Number(m[2]), Number(m[1]));
    return d ? { date: d, kind: 'text' } : null;
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    const d = utcDate(Number(m[1]), Number(m[2]), Number(m[3]));
    return d ? { date: d, kind: 'text' } : null;
  }
  return null;
}

export const formatDate = (d) =>
  `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;

// ---- Categories -------------------------------------------------------------

/** Known values for each category column (from the school's workbook). */
export const CATEGORIES = {
  level: ['N3', 'N4', 'N5', 'Higher', 'Advanced Higher'],
  previousConcern: ['Yes', 'No'],
  concern: ['Poor attendance', 'Poor behaviour', 'Poor test results'],
  teacherAction: [
    'Home Contacted', 'Referred to Guidance', 'Supported Study Offered',
    'Change of Level to be Considered', 'Additional Learner Conversation',
    'Other, detail in notes',
  ],
  ptAction: ['Learner conversation', 'Noted for information', 'All supports exhausted', 'None'],
};

export const normaliseCategory = (v) => String(v).toLowerCase().replace(/\s+/g, ' ').trim();

const KNOWN = Object.fromEntries(Object.entries(CATEGORIES)
  .map(([k, list]) => [k, new Map(list.map((x) => [normaliseCategory(x), x]))]));

/** The canonical spelling of a category value, or null if it isn't a known value. */
export function canonicalCategory(key, v) {
  if (v == null) return null;
  return KNOWN[key]?.get(normaliseCategory(v)) ?? null;
}

/**
 * Formula error values such as #N/A. Template rows often hold lookups that
 * show #N/A until a candidate number is typed; they count as empty.
 */
export const ERROR_VALUE = /^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!|NUM!|NULL!|ERROR!|SPILL!|CALC!)$/i;

/** Empty: nothing, only spaces, or a formula error such as #N/A. */
export const isBlankCell = (v) => v == null || (typeof v === 'string' && (v.trim() === '' || ERROR_VALUE.test(v.trim())));
