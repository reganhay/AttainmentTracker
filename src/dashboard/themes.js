/**
 * Concern themes. In the school's real logs the Attainment Concern column is
 * often typed in ("Non-attender", "poor N5 skills practice results"), not
 * chosen from a list, so the dashboard groups it into a few themes by
 * keywords. One concern can mention more than one theme.
 *
 * The fixed values (Poor attendance, Poor behaviour, Poor test results) fall
 * into their obvious themes, so the same view works for both kinds of log.
 */
import { CATEGORIES } from '../ingest/values.js';

export const THEMES = [
  { id: 'Attendance', words: [/attend/, /absen/, /truan/, /never (been )?seen/, /not (been )?seen/, /\blate(ness)?\b/, /missed/, /missing (lessons|classes|class)/] },
  { id: 'Behaviour', words: [/behav/, /disrupt/, /conduct/, /\brude/, /defian/, /\bphone/, /refus/, /exclu/, /\bremoved\b/] },
  { id: 'Results & assessments', words: [/result/, /\btests?\b/, /prelim/, /assess/, /\bexams?\b/, /\bgrades?\b/, /\bmarks?\b/, /\bfail/, /skills practice/, /\bscores?\b/, /attainment/, /\bunit\b/] },
  { id: 'Effort & engagement', words: [/homework/, /applica/, /effort/, /engag/, /course ?work/, /deadline/, /motivat/, /confiden/, /independent/, /organis/, /focus/, /concentrat/, /work rate/, /incomplete/, /not complet/, /\bfolio/, /dissertation/] },
  { id: 'Coping with the course', words: [/struggl/, /capab/, /\blevel\b/, /too (hard|difficult)/, /demand/, /impossible/, /behind/, /catch(ing)? up/] },
];
export const OTHER_THEME = 'Other';
export const NOT_GIVEN_THEME = 'Not given';
export const THEME_ORDER = [...THEMES.map((t) => t.id), OTHER_THEME, NOT_GIVEN_THEME];

/** The themes a concern's text mentions, in theme order. Blank gives "Not given"; no keyword gives "Other". */
export function themesOf(text) {
  if (text == null || String(text).trim() === '') return [NOT_GIVEN_THEME];
  const t = String(text).toLowerCase();
  const found = THEMES.filter((th) => th.words.some((w) => w.test(t))).map((th) => th.id);
  return found.length ? found : [OTHER_THEME];
}

/**
 * True when the Attainment Concern column uses the fixed list (at least 80% of
 * the values that are filled in). Then charts can also split by concern type.
 */
export function concernsAreFixedList(concerns) {
  let filled = 0;
  let known = 0;
  for (const c of concerns) {
    if (!c.concern) continue;
    filled++;
    if (CATEGORIES.concern.includes(c.concern)) known++;
  }
  return filled > 0 && known / filled >= 0.8;
}

/** Concerns per theme, in theme order, leaving out themes with none. */
export function countThemes(concerns) {
  const counts = new Map(THEME_ORDER.map((t) => [t, 0]));
  for (const c of concerns) for (const t of c.themes ?? themesOf(c.concern)) counts.set(t, counts.get(t) + 1);
  return THEME_ORDER.filter((t) => counts.get(t)).map((key) => ({ key, total: counts.get(key) }));
}
