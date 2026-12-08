/**
 * Settings profiles (PLAN.md, Stage 2 and rule P5).
 *
 * A profile remembers which sheets were included, each sheet's header row and
 * its column mapping, so next time loading is one click. It holds ONLY:
 * sheet names, true/false, row numbers and column letters. It never holds
 * cell values: not even the header text. validateProfile() enforces this
 * before saving and when loading, and rejects anything else.
 */
import { EXPECTED_COLUMNS, isDepartmentHeaderRow, matchColumn } from '../ingest/columns.js';
import { autoMapColumns, columnIndex, columnLetter } from '../ingest/headers.js';

export const PROFILE_KIND = 'attainment-tracker-settings';
export const PROFILE_VERSION = 1;
export const PROFILE_FILE_NAME = 'attainment-dashboard-settings.json';
export const MAX_PROFILE_BYTES = 64 * 1024;

const COLUMN_KEYS = new Set(EXPECTED_COLUMNS.map((c) => c.key));
const SHEET_NAME_MAX = 31; // Excel's limit
const NINE_DIGITS = /\d{9}/;

export class ProfileError extends Error {
  constructor(message) { super(message); this.name = 'ProfileError'; }
}

const isPlainObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

function onlyKeys(obj, allowed, where) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) throw new ProfileError(`Unexpected item "${k}" in ${where}.`);
}

/**
 * Check a profile holds nothing but settings. Throws ProfileError if not.
 * @returns the same profile
 */
export function validateProfile(p) {
  if (!isPlainObject(p)) throw new ProfileError('This is not a settings profile.');
  onlyKeys(p, ['kind', 'version', 'sheets'], 'the profile');
  if (p.kind !== PROFILE_KIND) throw new ProfileError('This is not an Attainment Tracker settings profile.');
  if (p.version !== PROFILE_VERSION) throw new ProfileError(`This settings profile is version ${p.version}; this dashboard reads version ${PROFILE_VERSION}.`);
  if (!Array.isArray(p.sheets) || p.sheets.length > 200) throw new ProfileError('The profile\'s sheet list is not valid.');
  const names = new Set();
  for (const s of p.sheets) {
    if (!isPlainObject(s)) throw new ProfileError('The profile\'s sheet list is not valid.');
    onlyKeys(s, ['name', 'included', 'headerRow', 'columns'], 'a sheet entry');
    if (typeof s.name !== 'string' || !s.name || s.name.length > SHEET_NAME_MAX) throw new ProfileError('A sheet name in the profile is not valid.');
    if (NINE_DIGITS.test(s.name)) throw new ProfileError('A sheet name in the profile looks like a candidate number, so the profile was rejected.');
    if (names.has(s.name)) throw new ProfileError(`Sheet "${s.name}" appears twice in the profile.`);
    names.add(s.name);
    if (typeof s.included !== 'boolean') throw new ProfileError(`Sheet "${s.name}": "included" must be true or false.`);
    if (s.headerRow !== null && !(Number.isInteger(s.headerRow) && s.headerRow >= 1 && s.headerRow <= 10000)) {
      throw new ProfileError(`Sheet "${s.name}": the header row must be a row number.`);
    }
    if (s.columns !== null) {
      if (!isPlainObject(s.columns)) throw new ProfileError(`Sheet "${s.name}": the column list is not valid.`);
      for (const [k, v] of Object.entries(s.columns)) {
        if (!COLUMN_KEYS.has(k)) throw new ProfileError(`Sheet "${s.name}": unknown column "${k}".`);
        if (v !== null && columnIndex(v) == null) throw new ProfileError(`Sheet "${s.name}": columns must be given as letters (A, B, …).`);
      }
    }
  }
  return p;
}

/**
 * Build a profile from the current choices.
 * @param {{ name: string, included: boolean }[]} sheets the sheet list
 * @param {Record<string, { headerIndex: number|null, mapping: Record<string, number|null>, confirmed: boolean }>} configs
 */
export function buildProfile(sheets, configs) {
  const profile = {
    kind: PROFILE_KIND,
    version: PROFILE_VERSION,
    sheets: sheets.map((s) => {
      const c = s.included ? configs[s.name] : null;
      const ok = c?.confirmed && c.headerIndex != null;
      return {
        name: s.name,
        included: s.included,
        headerRow: ok ? c.headerIndex + 1 : null,
        columns: ok
          ? Object.fromEntries(EXPECTED_COLUMNS.map(({ key }) => [key, c.mapping[key] == null ? null : columnLetter(c.mapping[key])]))
          : null,
      };
    }),
  };
  return validateProfile(profile);
}

export const profileToText = (p) => `${JSON.stringify(validateProfile(p), null, 2)}\n`;

/** Parse and check a profile file's text. */
export function parseProfile(text) {
  if (typeof text !== 'string' || text.length > MAX_PROFILE_BYTES) throw new ProfileError('This file is too large to be a settings profile.');
  let obj;
  try { obj = JSON.parse(text); } catch { throw new ProfileError('This file is not a settings profile (it could not be read).'); }
  return validateProfile(obj);
}

/**
 * Apply a profile to an opened workbook.
 * A sheet's saved header row is accepted (confirmed) only if that row still
 * looks like a header row, or its saved Candidate Number column still holds
 * the "Candidate Number" heading. Otherwise the user is asked to check it.
 * @param {{ name: string, included: boolean }[]} sheets current sheet list
 * @param {Record<string, unknown[][]>} dataByName sheet data
 * @param {object} profile a validated profile
 * @returns {{ sheets: object[], configs: Record<string, object>, notes: string[] }}
 */
export function applyProfile(sheets, dataByName, profile) {
  const saved = new Map(profile.sheets.map((s) => [s.name, s]));
  const notes = [];
  const configs = {};
  const next = sheets.map((s) => {
    const p = saved.get(s.name);
    if (!p) {
      notes.push(`"${s.name}" is not in the profile, so it was left as found (${s.included ? 'included' : 'excluded'}).`);
      return s;
    }
    if (p.included && p.headerRow != null) {
      const data = dataByName[s.name] ?? [];
      const headerIndex = p.headerRow - 1;
      const auto = autoMapColumns(data[headerIndex]).mapping;
      const mapping = { ...auto };
      for (const [k, letter] of Object.entries(p.columns ?? {})) mapping[k] = letter == null ? null : columnIndex(letter);
      const headerRow = data[headerIndex];
      const cnCell = mapping.candidateNumber == null ? null : headerRow?.[mapping.candidateNumber];
      const stillFits = mapping.candidateNumber != null
        && (isDepartmentHeaderRow(headerRow) || matchColumn(cnCell) === 'candidateNumber');
      configs[s.name] = { headerIndex, mapping, confirmed: stillFits, fromProfile: true };
      if (!stillFits) notes.push(`"${s.name}": the saved header row (row ${p.headerRow}) no longer matches. Please check it.`);
    }
    return { ...s, included: p.included };
  });
  for (const name of saved.keys()) {
    if (!sheets.some((s) => s.name === name)) notes.push(`"${name}" is in the profile but not in this workbook.`);
  }
  return { sheets: next, configs, notes };
}
