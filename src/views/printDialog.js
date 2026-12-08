/**
 * The warning shown before anything is printed (PLAN.md, rule P6 and Stage 5b).
 * A modal <dialog>: it traps focus, Escape cancels, and focus goes back to the
 * button that opened it. Nothing is printed unless the user chooses Print.
 */
import { h } from './dom.js';

/**
 * @param {{ title: string, lead: string, points: string[], options?: { key: string, label: string, checked: boolean }[],
 *   confirmLabel?: string, tone?: 'personal'|'summary' }} o
 * @returns {Promise<Record<string, boolean>|null>} the chosen options, or null if cancelled
 */
export function confirmPrint({ title, lead, points, options = [], confirmLabel = 'Print', tone = 'personal' }) {
  const opener = document.activeElement;
  return new Promise((resolve) => {
    const boxes = options.map((o) => h('input', { type: 'checkbox', id: `print-opt-${o.key}`, 'data-testid': `print-opt-${o.key}`, checked: o.checked }));
    let result = null;
    const dialog = h('dialog', { class: 'print-dialog', 'aria-labelledby': 'print-dialog-title', 'aria-describedby': 'print-dialog-lead', 'data-testid': 'print-dialog' },
      h('h2', { id: 'print-dialog-title' }, title),
      h('p', { id: 'print-dialog-lead', class: tone === 'summary' ? 'notice-box' : 'warning' }, h('strong', {}, lead)),
      h('ul', {}, points.map((p) => h('li', {}, p))),
      options.length
        ? h('fieldset', { class: 'print-options' },
          h('legend', {}, 'Include'),
          options.map((o, i) => h('label', { class: 'toggle', for: `print-opt-${o.key}` }, boxes[i], o.label)))
        : null,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'secondary', 'data-testid': 'print-cancel', onclick: () => dialog.close() }, 'Cancel'),
        h('button', {
          type: 'button', class: 'primary', 'data-testid': 'print-confirm',
          onclick: () => { result = Object.fromEntries(options.map((o, i) => [o.key, boxes[i].checked])); dialog.close(); },
        }, confirmLabel)));
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (opener?.isConnected) opener.focus();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
    // Start on Cancel, so pressing Enter straight away doesn't print.
    dialog.querySelector('[data-testid="print-cancel"]').focus();
  });
}
