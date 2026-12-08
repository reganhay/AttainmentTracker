import './styles.css';
import readExcelFile from 'read-excel-file/browser';
import { PRIVACY_NOTICE } from './privacy.js';
import { loadWorkbook, WorkbookLoadError } from './ingest/loadWorkbook.js';
import { includedSheets, listSheets } from './ingest/sheets.js';
import { h } from './views/dom.js';
import { renderLoadScreen } from './views/loadScreen.js';
import { renderSheetPicker } from './views/sheetPicker.js';

export const APP_VERSION = __APP_VERSION__;

/**
 * All workbook data lives in this one in-memory object and nowhere else
 * (no storage, no files, no network: PLAN.md rules P2–P4). "Close this file"
 * and closing the window both drop it.
 */
const initialState = () => ({ step: 'load', busy: false, error: null, workbook: null, sheets: [] });
let state = initialState();

function setState(patch) {
  state = { ...state, ...patch };
  render();
}

async function openFile(file, error) {
  if (!file) { setState({ error: error ?? null }); return; }
  setState({ busy: true, error: null });
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const workbook = await loadWorkbook(bytes, file.name, (b) => readExcelFile(b));
    setState({ step: 'sheets', busy: false, workbook, sheets: listSheets(workbook.sheets) });
  } catch (err) {
    const message = err instanceof WorkbookLoadError ? err.message : 'The workbook could not be read. If it is open in Excel, close it and try again.';
    setState({ busy: false, error: message });
  }
}

const reset = () => { state = initialState(); render(); };

function renderNextStep() {
  const chosen = includedSheets(state.sheets);
  return h('section', { class: 'card', 'aria-labelledby': 'next-heading', 'data-testid': 'next-step' },
    h('div', { class: 'card-head' },
      h('h2', { id: 'next-heading' }, '3. Confirm header rows'),
      h('button', { type: 'button', class: 'link', onclick: () => setState({ step: 'sheets' }) }, 'Back to sheets'),
    ),
    h('p', {}, `${chosen.length} sheet${chosen.length === 1 ? '' : 's'} included:`),
    h('ul', { 'data-testid': 'chosen-sheets' },
      chosen.map((s) => h('li', {}, s.name, s.headerRow ? ` (header row ${s.headerRow} suggested)` : ' (header row to be chosen)'))),
    h('p', { class: 'muted' }, 'Coming in Stage 2: confirm each sheet\'s header row and check the data.'),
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
      onContinue: () => setState({ step: 'headers' }),
      onReset: reset,
    });
  } else body = renderNextStep();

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
