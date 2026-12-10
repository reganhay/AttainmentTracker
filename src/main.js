import './styles.css';
import readExcelFile from 'read-excel-file/browser';
import { PRIVACY_NOTICE } from './privacy.js';
import { checkFile, friendlyFileError, loadWorkbook } from './ingest/loadWorkbook.js';
import { includedSheets, listSheets } from './ingest/sheets.js';
import { initialHeaderConfig, withHeaderRow, withMapping } from './ingest/headers.js';
import { reportLevel, validateSheet } from './ingest/validate.js';
import { applyProfile, buildProfile, parseProfile, profileToText, PROFILE_FILE_NAME, ProfileError } from './settings/profile.js';
import { h } from './views/dom.js';
import { saveTextFile } from './views/files.js';
import { renderLoadScreen } from './views/loadScreen.js';
import { renderSheetPicker } from './views/sheetPicker.js';
import { renderHeaderStep } from './views/headerStep.js';
import { renderReadyScreen } from './views/readyScreen.js';
import { buildModel, modelSummary } from './model/index.js';
import { initialDashState, renderDashboard } from './views/dashboard.js';
import { applyFilters } from './dashboard/filters.js';
import { confirmPrint } from './views/printDialog.js';
import { buildPrintReport, PERSONAL_FOOTER, PERSONAL_WATERMARK, printSpec, SUMMARY_FOOTER } from './views/printReport.js';

export const APP_VERSION = __APP_VERSION__;

/**
 * All workbook data lives in this one in-memory object and nowhere else
 * (no storage, no files, no network: PLAN.md rules P2–P4). "Close this file"
 * and closing the window both drop it.
 */
const initialState = () => ({
  step: 'load', busy: false, error: null, workbook: null, sheets: [],
  configs: {}, current: null, headerMode: 'summary', showColumns: false, showNames: false, previewRows: {},
  profileError: null, profileNotes: [], saveMessage: null, model: null,
  dash: initialDashState(), today: new Date(),
});
let state = initialState();

function setState(patch) {
  state = { ...state, ...patch };
  render();
}

const dataByName = () => Object.fromEntries((state.workbook?.sheets ?? []).map((s) => [s.name, s.data]));

async function openFile(file, error) {
  if (!file) { setState({ error: error ?? null }); return; }
  setState({ busy: true, error: null });
  try {
    checkFile(file);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const workbook = await loadWorkbook(bytes, file.name, (b) => readExcelFile(b));
    setState({ ...initialState(), step: 'sheets', workbook, sheets: listSheets(workbook.sheets) });
  } catch (err) {
    setState({ busy: false, error: friendlyFileError(err).message });
  }
}

const reset = () => { clearPrintReport(); state = initialState(); render(); };

/** Header configs for the included sheets, keeping any already made. */
function ensureConfigs(sheets, configs) {
  const data = dataByName();
  const out = { ...configs };
  for (const s of includedSheets(sheets)) out[s.name] ??= initialHeaderConfig(data[s.name] ?? []);
  return out;
}

const firstUnconfirmed = (sheets, configs) => {
  const inc = includedSheets(sheets);
  return (inc.find((s) => !configs[s.name]?.confirmed) ?? inc[0])?.name ?? null;
};

function goToHeaders() {
  const configs = ensureConfigs(state.sheets, state.configs);
  setState({ step: 'headers', headerMode: 'summary', configs, current: firstUnconfirmed(state.sheets, configs), saveMessage: null });
}

async function loadProfileFile(file) {
  try {
    if (file.size > 64 * 1024) throw new ProfileError('This file is too large to be a settings profile.');
    const profile = parseProfile(await file.text());
    const { sheets, configs, notes } = applyProfile(state.sheets, dataByName(), profile);
    state = { ...state, sheets, configs: { ...state.configs, ...configs }, profileError: null, profileNotes: notes };
    goToHeaders();
  } catch (err) {
    setState({ profileError: err instanceof ProfileError ? err.message : 'The settings profile could not be read.' });
  }
}

function updateConfig(name, fn) {
  setState({ configs: { ...state.configs, [name]: fn(state.configs[name]) }, saveMessage: null });
}

function confirmSheet(name) {
  const configs = { ...state.configs, [name]: { ...state.configs[name], confirmed: true } };
  const allDone = includedSheets(state.sheets).every((s) => configs[s.name]?.confirmed);
  // Once every sheet is confirmed, go back to the summary, where Continue is.
  setState({ configs, current: firstUnconfirmed(state.sheets, configs) ?? name, headerMode: allDone ? 'summary' : state.headerMode });
}

function confirmAllSuggested() {
  const data = dataByName();
  const configs = { ...state.configs };
  for (const s of includedSheets(state.sheets)) {
    const c = configs[s.name];
    if (!c || c.confirmed || c.headerIndex == null || c.suggested?.confident === false) continue;
    if (reportLevel(validateSheet(data[s.name], c.headerIndex, c.mapping)) === 'error') continue;
    configs[s.name] = { ...c, confirmed: true };
  }
  setState({ configs, current: firstUnconfirmed(state.sheets, configs) });
}

function saveProfile() {
  const profile = buildProfile(state.sheets, state.configs); // checked: settings only, no cell values
  saveTextFile(PROFILE_FILE_NAME, profileToText(profile));
  setState({ saveMessage: `Saved "${PROFILE_FILE_NAME}" to your downloads. It contains sheet names, row numbers and column letters only: no pupil data.` });
}

/** Combine the confirmed sheets into the linked, in-memory model (Stage 3). */
function goToReady() {
  const data = dataByName();
  const sheets = includedSheets(state.sheets).map((s) => {
    const c = state.configs[s.name];
    return { name: s.name, data: data[s.name] ?? [], headerIndex: c.headerIndex, mapping: c.mapping };
  });
  const today = new Date();
  const model = buildModel(sheets, { today });
  // Each sheet's data check (counts and row numbers only), for the dashboard's Data check tab.
  model.checks = sheets.map((s) => ({ name: s.name, headerRow: s.headerIndex + 1, report: validateSheet(s.data, s.headerIndex, s.mapping) }));
  setState({ step: 'ready', today, model, dash: initialDashState() });
}

function render() {
  const root = document.getElementById('app');
  let body;
  if (state.step === 'load') body = renderLoadScreen({ onFile: openFile, busy: state.busy, error: state.error });
  else if (state.step === 'sheets') {
    body = renderSheetPicker({
      fileName: state.workbook.fileName,
      sheets: state.sheets,
      onChange: (sheets) => setState({ sheets }),
      onContinue: () => { state.profileNotes = []; goToHeaders(); },
      onReset: reset,
      onProfileFile: loadProfileFile,
      profileError: state.profileError,
    });
  } else if (state.step === 'headers') {
    const data = dataByName();
    body = renderHeaderStep({
      sheets: includedSheets(state.sheets),
      configs: state.configs,
      dataByName: data,
      current: state.current,
      mode: state.headerMode,
      showColumns: state.showColumns,
      showNames: state.showNames,
      previewRows: state.previewRows,
      notes: state.profileNotes,
      saveMessage: state.saveMessage,
      onSelectSheet: (name) => setState({ current: name }),
      onMode: (headerMode, name) => setState({ headerMode, current: name ?? firstUnconfirmed(state.sheets, state.configs) ?? state.current }),
      onToggleColumns: (showColumns) => setState({ showColumns }),
      onHeaderRow: (name, r) => updateConfig(name, (c) => ({ ...withHeaderRow(c, data[name], r), fromProfile: false })),
      onMapping: (name, key, idx) => updateConfig(name, (c) => withMapping(c, key, idx)),
      onConfirm: confirmSheet,
      onConfirmAll: confirmAllSuggested,
      onToggleNames: (showNames) => setState({ showNames }),
      onMoreRows: (name, n) => setState({ previewRows: { ...state.previewRows, [name]: n } }),
      onBack: () => setState({ step: 'sheets', profileError: null }),
      onSaveProfile: saveProfile,
      onContinue: goToReady,
    });
  } else if (state.step === 'dashboard') {
    body = renderDashboard({
      model: state.model,
      dash: state.dash,
      today: state.today,
      fileName: state.workbook.fileName,
      onChange: (patch) => setState({ dash: { ...state.dash, ...patch } }),
      onBack: () => setState({ step: 'ready' }),
      onReset: reset,
      onPrint: startPrint,
    });
  } else {
    body = renderReadyScreen({
      model: state.model,
      summary: modelSummary(state.model),
      onBack: () => setState({ step: 'headers', model: null }),
      onOpen: () => setState({ step: 'dashboard' }),
    });
  }

  // The screen is rebuilt on every change; keep keyboard focus where it was.
  const active = document.activeElement;
  const focusedId = active?.id;
  const focusAfter = active?.dataset?.focusAfter;
  const caret = active && typeof active.selectionStart === 'number' && /^(text|search)$/.test(active.type)
    ? [active.selectionStart, active.selectionEnd] : null;
  const skip = h('a', { class: 'skip-link', href: '#main', onclick: (e) => { e.preventDefault(); document.getElementById('main')?.focus(); } }, 'Skip to main content');
  root.replaceChildren(
    skip,
    h('header', { class: 'app-header' },
      h('h1', {}, 'Attainment Tracker Dashboard'),
      h('span', { class: 'version' }, `v${APP_VERSION}`)),
    h('main', { id: 'main', tabindex: '-1', class: state.step === 'dashboard' ? 'wide' : null },
      h('p', { class: 'privacy-notice', role: 'note', 'data-testid': 'privacy-notice' },
        h('strong', {}, 'Data protection:'), ' ', PRIVACY_NOTICE),
      h('div', { class: 'print-watermark', 'aria-hidden': 'true' }, PERSONAL_WATERMARK),
      h('p', { class: 'print-only print-warning', 'data-testid': 'print-warning' },
        h('strong', {}, 'Contains personal data about pupils. '),
        'Printed ', h('span', { class: 'print-date' }, printDate()), ' from the Attainment Tracker Dashboard. ',
        'Keep it secure, do not leave it unattended, and shred it when it is no longer needed.'),
      body),
  );
  restoreFocus({ focusedId, focusAfter, caret });
  announce();
}

function printDate() {
  return new Date().toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' });
}

// ---- Keyboard focus and screen-reader announcements (Stage 5) ----------------

const HEADINGS = { load: 'load-heading', sheets: 'sheets-heading', headers: 'headers-heading', ready: 'ready-heading', dashboard: 'dashboard-heading' };
let shown = { step: 'load', profile: null, teacher: null, teacherState: null, page: null, depth: 0, tab: 'overview' };

function focusById(id) {
  const el = id && document.getElementById(id);
  if (!el || el.disabled) return false;
  el.focus();
  return document.activeElement === el;
}

/** Focus the button that opened something, found again by a data attribute; false if it has gone. */
function focusOpener(attr, value) {
  const el = value != null && document.querySelector(`#dash-panel [data-${attr}="${CSS.escape(value)}"]`);
  if (!el) return false;
  el.focus();
  return document.activeElement === el;
}

/**
 * Where focus goes after a render:
 * - a new screen: its heading, so a screen reader reads where you are;
 * - a pupil profile, teacher page, department page or theme page opened: its heading;
 *   closed: the button that opened it (or the heading of the page underneath, or the tab);
 * - otherwise the element that had focus (found again by id), or the first
 *   element named in its data-focus-after that can take focus.
 */
function restoreFocus({ focusedId, focusAfter, caret }) {
  const before = shown;
  const onDash = state.step === 'dashboard';
  const profile = onDash ? state.dash.profile : null;
  const teacher = onDash && !profile ? state.dash.teacher : null;
  // teacherState is the teacher page underneath a profile too, so returning to it from a profile isn't "opening" it.
  const teacherState = onDash ? state.dash.teacher : null;
  const top = onDash ? state.dash.pages.at(-1) : null;
  const page = top ? `${top.kind}:${top.key}` : null;
  const depth = onDash ? state.dash.pages.length : 0;
  shown = { step: state.step, profile, teacher, teacherState, page, depth, tab: state.dash.tab };
  const underneath = () => (teacher ? focusById('teacher-heading') : page ? focusById('page-heading') : false) || focusById(`tab-${state.dash.tab}`);

  if (before.step !== state.step) { focusById(HEADINGS[state.step]); return; }
  // A dashboard tab chosen from a page or profile keeps focus on the tab.
  if (onDash && focusedId?.startsWith('tab-') && document.getElementById(focusedId)?.getAttribute('role') === 'tab' && focusById(focusedId)) return;
  if (profile && profile !== before.profile) { focusById('profile-heading'); return; }
  if (teacher && teacher !== before.teacherState) { focusById('teacher-heading'); return; }
  if (!profile && !teacher && page && page !== before.page && depth >= before.depth) { focusById('page-heading'); return; }
  if (!profile && before.profile) {
    if (!focusOpener('cn', before.profile)) underneath();
    return;
  }
  if (!teacher && before.teacher) {
    if (!focusOpener('teacher', before.teacher)) underneath();
    return;
  }
  if (depth < before.depth) {
    if (!focusOpener('page', before.page)) underneath();
    return;
  }
  if (focusById(focusedId)) {
    const el = document.activeElement;
    if (caret && typeof el.setSelectionRange === 'function') el.setSelectionRange(...caret);
    return;
  }
  // data-focus-after can name several ids: the first that can take focus wins.
  for (const id of (focusAfter ?? '').split(' ').filter(Boolean)) if (focusById(id)) return;
}

/**
 * One live region that is never rebuilt, so screen readers hear changes such
 * as "Showing 40 of 300 concerns". Views mark the text to read with
 * data-announce. Counts only: never names, numbers or notes.
 */
const announcer = h('div', { class: 'visually-hidden', role: 'status', 'aria-live': 'polite', 'data-testid': 'announcer' });
document.body.append(announcer);
let lastAnnouncement = '';
let lastAnnouncedStep = null;
function announce() {
  const text = [...document.querySelectorAll('#app [data-announce]')].map((el) => el.textContent.trim()).filter(Boolean).join(' ');
  const stepChanged = lastAnnouncedStep !== state.step;
  lastAnnouncedStep = state.step;
  if (stepChanged) { lastAnnouncement = text; return; } // the focused heading announces a new screen
  if (text === lastAnnouncement) return;
  lastAnnouncement = text;
  announcer.textContent = text;
}

/** If something unexpected fails, say so plainly instead of leaving a broken page. */
function showUnexpectedError() {
  const root = document.getElementById('app');
  if (!root || root.querySelector('[data-testid="unexpected-error"]')) return;
  root.prepend(h('p', { class: 'error unexpected', role: 'alert', 'data-testid': 'unexpected-error' },
    'Something went wrong in the dashboard. Nothing has been saved or sent anywhere. ',
    h('button', { type: 'button', class: 'link', onclick: () => location.reload() }, 'Reload the page'),
    ' and open the workbook again.'));
}
window.addEventListener('error', showUnexpectedError);
window.addEventListener('unhandledrejection', showUnexpectedError);

// ---- Print buttons (Stage 5b) ------------------------------------------------------

/**
 * A printed report is built just before printing into #print-root, which is
 * hidden on screen; while it is there, the print layout shows it instead of
 * the screen. It is emptied as soon as printing ends (rule P3: no copies kept).
 */
const printRoot = h('div', { id: 'print-root', 'data-testid': 'print-root' });
document.body.append(printRoot);
const pageStyle = h('style', { id: 'print-page-style' });
document.head.append(pageStyle);
let printingReport = false;

function clearPrintReport() {
  printingReport = false;
  printRoot.replaceChildren();
  document.body.classList.remove('printing-report', 'printing-profile', 'printing-table', 'printing-summary');
}

async function startPrint(kind) {
  if (state.step !== 'dashboard') return;
  const filtered = applyFilters(state.model.concerns, state.dash.filters);
  const ctx = { model: state.model, dash: state.dash, filtered };
  const spec = printSpec(kind, ctx);
  const options = await confirmPrint(spec);
  if (!options || state.step !== 'dashboard') return;
  clearPrintReport();
  printRoot.append(buildPrintReport({ kind, ...ctx, options, printedAt: printDate() }));
  document.body.classList.add('printing-report', `printing-${kind}`);
  printingReport = true;
  window.print();
}

/** Footer on every printed page (Chrome and Edge 131+ draw @page margin boxes). */
const cssString = (s) => `"${s.replace(/[\\"]/g, '\\$&').replace(/\n/g, ' ')}"`;
function setPageFooter() {
  const footer = document.body.classList.contains('printing-summary') ? SUMMARY_FOOTER : PERSONAL_FOOTER;
  // The concern table has 13 columns: it fits across a landscape page.
  const size = document.body.classList.contains('printing-table') ? 'size: A4 landscape; ' : '';
  pageStyle.textContent = `@page { ${size}margin: 14mm 12mm 16mm;
  @bottom-left { content: ${cssString(`${footer} Printed ${printDate()}.`)}; font: 7.5pt "Segoe UI", system-ui, sans-serif; color: #333; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 7.5pt "Segoe UI", system-ui, sans-serif; color: #333; }
}`;
}

window.addEventListener('beforeprint', () => {
  // A report left over from a print that never finished must not be printed by Ctrl+P.
  if (!printingReport) clearPrintReport();
  for (const el of document.querySelectorAll('.print-date')) el.textContent = printDate();
  setPageFooter();
});
window.addEventListener('afterprint', clearPrintReport);

// Stop the browser opening a file dropped outside the drop zone.
for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => e.preventDefault());

render();
