/**
 * Content-Security-Policy for the built dashboard (PLAN.md, rule P2).
 *
 * The page may run only its own inlined code. It cannot load anything from,
 * or send anything to, the network: no fetch/XHR/WebSocket (connect-src),
 * no external scripts, styles, images or fonts, no form submissions and no
 * embedding. blob: workers are allowed for the spreadsheet reader, which
 * unzips files in a background thread created in memory.
 */
export const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  'worker-src blob:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "manifest-src 'none'",
  "media-src 'none'",
].join('; ');

export const PRIVACY_NOTICE =
  'Pupil data stays on this device. The file is read into memory only, ' +
  'nothing is uploaded or saved, and everything is cleared when you close this window.';
