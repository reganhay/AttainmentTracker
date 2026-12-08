import './styles.css';
import readExcelFile from 'read-excel-file/browser';
import { PRIVACY_NOTICE } from './privacy.js';
import { loadWorkbook, WorkbookLoadError } from './ingest/loadWorkbook.js';
import { includedSheets, listSheets } from './ingest/sheets.js';
import { initialHeaderConfig, withHeaderRow, withMapping } from './ingest/headers.js';
import { reportLevel, validateSheet } from './ingest/validate.js';
import { applyProfile, buildProfile, parseProfile, profileToText, PROFILE_FILE_NAME, ProfileError } from './settings/profile.js';
import { h } from './views/dom.js';
import { saveTextFile } from './views/files.js';
import { renderLoadScreen } from './views/loadScreen.js';
import { renderSheetPicker } from './views/sheetPicker.js';
import { renderHeaderStep } from './views/headerStep.js';

export const APP_VERSION = __APP_VERSION__;

/**
 * All workbook data lives in this one in-memory object and nowhere else
 * (no storage, no files, no network: PLAN.md rules P2–P4). "Close this file"
 * and closing the window both drop it.
 */
const initialState = () => ({
  step: 'load', busy: false, error: null, workbook: null, sheets: [],
  configs: {}, current: null, showNames: false, previewRows: {},
  profileError: null, profileNotes: [], saveMessage: null,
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
    const bytes = new Uint8Array(await file.arrayBuffer());
    const workbook = await loadWorkbook(bytes, file.name, (b) => readExcelFile(b));
    setState({ ...initialState(), step: 'sheets', workbook, sheets: listSheets(workbook.sheets) });
  } catch (err) {
    const message = err instanceof WorkbookLoadError ? err.message : 'The workbook could not be read. If it is open in Excel, close it and try again.';
    setState({ busy: false, error: message });
  }
}

const reset = () => { state = initialState(); render(); };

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
  setState({ step: 'headers', configs, current: firstUnconfirmed(state.sheets, configs), saveMessage: null });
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
  setState({ configs, current: firstUnconfirmed(state.sheets, configs) ?? name });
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

function renderReady() {
  const data = dataByName();
  const chosen = includedSheets(state.sheets);
  const total = chosen.reduce((n, s) => {
    const c = state.configs[s.name];
    return n + validateSheet(data[s.name], c.headerIndex, c.mapping).rowsRead;
  }, 0);
  return h('section', { class: 'card', 'aria-labelledby': 'ready-heading', 'data-testid': 'ready' },
    h('div', { class: 'card-head' },
      h('h2', { id: 'ready-heading' }, 'Ready'),
      h('button', { type: 'button', class: 'link', onclick: () => setState({ step: 'headers' }) }, 'Back to header rows'),
    ),
    h('p', { 'data-testid': 'ready-summary' }, `${total} concern rows from ${chosen.length} sheet${chosen.length === 1 ? '' : 's'}.`),
    h('p', { class: 'muted' }, 'Coming in Stages 3 and 4: linking pupils across departments and the dashboard.'),
  );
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
      showNames: state.showNames,
      previewRows: state.previewRows,
      notes: state.profileNotes,
      saveMessage: state.saveMessage,
      onSelectSheet: (name) => setState({ current: name }),
      onHeaderRow: (name, r) => updateConfig(name, (c) => ({ ...withHeaderRow(c, data[name], r), fromProfile: false })),
      onMapping: (name, key, idx) => updateConfig(name, (c) => withMapping(c, key, idx)),
      onConfirm: confirmSheet,
      onConfirmAll: confirmAllSuggested,
      onToggleNames: (showNames) => setState({ showNames }),
      onMoreRows: (name, n) => setState({ previewRows: { ...state.previewRows, [name]: n } }),
      onBack: () => setState({ step: 'sheets', profileError: null }),
      onSaveProfile: saveProfile,
      onContinue: () => setState({ step: 'ready' }),
    });
  } else body = renderReady();

  // The screen is rebuilt on every change; keep keyboard focus where it was.
  const focusedId = document.activeElement?.id;
  root.replaceChildren(
    h('header', { class: 'app-header' },
      h('h1', {}, 'Attainment Tracker Dashboard'),
      h('span', { class: 'version' }, `v${APP_VERSION}`)),
    h('main', {},
      h('p', { class: 'privacy-notice', role: 'note', 'data-testid': 'privacy-notice' },
        h('strong', {}, 'Data protection:'), ' ', PRIVACY_NOTICE),
      body),
  );
  if (focusedId) document.getElementById(focusedId)?.focus();
}

// Stop the browser opening a file dropped outside the drop zone.
for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => e.preventDefault());

render();
