/**
 * Step 1: choose the workbook (file picker or drag and drop).
 * The file is read straight into memory; nothing is uploaded or saved.
 */
import { h } from './dom.js';

/**
 * @param {{ onFile: (file: File) => void, busy: boolean, error: string|null }} opts
 */
export function renderLoadScreen({ onFile, busy, error }) {
  const input = h('input', {
    type: 'file',
    id: 'workbook-input',
    accept: '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    class: 'visually-hidden',
    'data-testid': 'file-input',
    disabled: busy,
    onchange: () => {
      const file = input.files?.[0];
      input.value = ''; // don't keep a reference to the file on the page
      if (file) onFile(file);
    },
  });

  const zone = h('label', { for: 'workbook-input', class: 'dropzone', 'data-testid': 'dropzone' },
    h('span', { class: 'dropzone-main' }, busy ? 'Reading workbook…' : 'Choose the attainment-log workbook'),
    h('span', { class: 'dropzone-sub' }, busy ? '' : 'or drag and drop the .xlsx file here'),
  );

  const setOver = (on) => zone.classList.toggle('dragover', on);
  zone.addEventListener('dragenter', (e) => { e.preventDefault(); setOver(true); });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); setOver(true); });
  zone.addEventListener('dragleave', () => setOver(false));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    setOver(false);
    if (busy) return;
    const files = e.dataTransfer?.files;
    if (files?.length > 1) { onFile(null, 'Please drop one workbook at a time.'); return; }
    if (files?.[0]) onFile(files[0]);
  });

  return h('section', { class: 'card', 'aria-labelledby': 'load-heading' },
    h('h2', { id: 'load-heading', tabindex: '-1' }, '1. Open the workbook'),
    h('p', { class: 'muted' }, 'Open the attainment log from your device or council drive. It is read on this device only.'),
    input,
    zone,
    h('p', { class: 'status', role: 'status', 'aria-live': 'polite', 'data-testid': 'load-status' }, busy ? 'Reading workbook…' : ''),
    error ? h('p', { class: 'error', role: 'alert', 'data-testid': 'load-error' }, error) : null,
  );
}
