/**
 * On-screen privacy toggles for screen sharing and projecting (PLAN.md, Stage 4):
 * mask names (initials only) and hide notes.
 */

const initial = (s) => (s ? `${[...s.trim()][0]?.toUpperCase() ?? ''}.` : '');

/** "Alex Fakename", or "A. F." when masked. */
export function displayName(p, mask) {
  if (!p.knownAs && !p.surname) return 'Name not given';
  if (mask) return [initial(p.knownAs), initial(p.surname)].filter(Boolean).join(' ');
  return [p.knownAs, p.surname].filter(Boolean).join(' ');
}

/** Surname first, for sorted lists. */
export function sortName(p, mask) {
  if (mask) return displayName(p, true);
  if (!p.knownAs && !p.surname) return 'Name not given';
  return [p.surname, p.knownAs].filter(Boolean).join(', ');
}

export const HIDDEN_NOTE = 'Notes hidden';
