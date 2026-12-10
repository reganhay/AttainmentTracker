/**
 * Small HTML charts for the dashboard (PLAN.md, Stage 4). No chart library:
 * plain elements sized with CSS, so the page stays one small offline file.
 *
 * Every chart has a legend when it shows two or more series, a value at the
 * end of each bar, a tooltip on hover and keyboard focus, and a
 * "Show as a table" view, so nothing depends on colour or hovering alone.
 * Labels come from the workbook, so they are always set as text, never HTML.
 */
import { h } from './dom.js';
import { formatDate } from '../ingest/values.js';
import { CONCERN_TYPES, OTHER } from '../dashboard/aggregate.js';

/** Fixed colour slot for each concern type (never reassigned when filters change). */
export const SERIES = [...CONCERN_TYPES, OTHER];
export const seriesClass = (name) => `series-${Math.max(0, SERIES.indexOf(name)) + 1}`;

const fmt = (n) => n.toLocaleString('en-GB');

/** Attributes read by the shared tooltip (see attachTooltip). */
const tip = (value, label) => ({ 'data-tip-value': value, 'data-tip-label': label });

function legend(series) {
  return h('ul', { class: 'legend', 'aria-label': 'Key' },
    series.map((s) => h('li', {}, h('span', { class: `swatch ${seriesClass(s)}`, 'aria-hidden': 'true' }), s)));
}

export function tableView(caption, headers, rows) {
  return h('details', { class: 'chart-table' },
    h('summary', {}, 'Show as a table'),
    h('div', { class: 'table-wrap' },
      h('table', { class: 'data' },
        h('caption', { class: 'visually-hidden' }, caption),
        h('thead', {}, h('tr', {}, headers.map((x, i) => h('th', { scope: 'col', class: i ? 'num' : null }, x)))),
        h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x, i) => (i ? h('td', { class: 'num' }, x) : h('th', { scope: 'row' }, x)))))))));
}

const empty = () => h('p', { class: 'muted chart-empty' }, 'No concerns match the filters.');

/**
 * Horizontal bars, one per row, optionally split by concern type.
 * @param {{ title: string, testid: string, rows: { key: string, total: number, parts?: Record<string, number> }[],
 *   stacked?: boolean, onSelect?: (key: string) => void, selectHint?: string, unit?: string }} o
 */
export function barChart({ title, testid, rows, stacked = false, onSelect = null, selectHint = '', unit = 'concerns', focusAfter = null, selected = null, dataOf = null }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  const series = stacked ? SERIES.filter((s) => rows.some((r) => r.parts?.[s])) : [];
  const body = rows.map((r) => {
    const label = r.key;
    const bar = h('span', { class: 'bar' });
    bar.style.width = `${(r.total / max) * 100}%`;
    if (stacked) {
      for (const s of series) {
        const n = r.parts?.[s] ?? 0;
        if (!n) continue;
        const seg = h('span', { class: `seg ${seriesClass(s)}`, ...tip(fmt(n), `${label}: ${s}`) });
        seg.style.flexGrow = String(n);
        bar.append(seg);
      }
    } else {
      bar.append(h('span', { class: 'seg series-1' }));
    }
    const summary = stacked ? series.filter((s) => r.parts?.[s]).map((s) => `${s} ${r.parts[s]}`).join(', ') : '';
    // The accessible name starts with the visible label and value, then adds
    // the unit, the split by type and the hint for screen readers.
    const extra = ` ${unit}${summary ? ` (${summary})` : ''}${onSelect && selectHint ? `. ${selectHint}` : ''}`;
    const inner = [
      h('span', { class: 'bar-label' }, label), ' ',
      h('span', { class: 'bar-track', 'aria-hidden': 'true' }, bar),
      h('span', { class: 'bar-value' }, fmt(r.total)),
      h('span', { class: 'visually-hidden' }, extra),
    ];
    return onSelect
      ? h('button', {
        type: 'button', id: `${testid}-bar-${rows.indexOf(r)}`, class: `bar-row${selected === label ? ' selected' : ''}`,
        'aria-pressed': dataOf ? null : String(selected === label), 'data-focus-after': focusAfter, ...(dataOf ? dataOf(label) : {}),
        ...tip(fmt(r.total), `${label} (${unit})`), onclick: () => onSelect(label),
      }, inner)
      : h('div', { class: 'bar-row', role: 'listitem', tabindex: '0', ...tip(fmt(r.total), `${label} (${unit})`) }, inner);
  });

  const headers = ['', 'Total', ...series];
  return h('figure', { class: 'chart', 'data-testid': testid },
    h('figcaption', {}, title),
    rows.length ? [
      series.length > 1 ? legend(series) : null,
      h('div', { class: 'bars', role: onSelect ? null : 'list' }, body),
      onSelect && selectHint ? h('p', { class: 'muted small' }, selectHint) : null,
      tableView(title, headers, rows.map((r) => [r.key, fmt(r.total), ...series.map((s) => fmt(r.parts?.[s] ?? 0))])),
    ] : empty());
}

/** Round an axis maximum up to a clean number with about 4 steps. */
export function niceTicks(max) {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw && Number.isInteger(s)) ?? Math.ceil(raw);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return ticks;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;

/**
 * Concerns per week as columns.
 * @param {{ title: string, testid: string, weeks: { week: Date, count: number }[] }} o
 */
export function weekChart({ title, testid, weeks }) {
  if (!weeks.length) return h('figure', { class: 'chart', 'data-testid': testid }, h('figcaption', {}, title), empty());
  const ticks = niceTicks(Math.max(...weeks.map((w) => w.count)));
  const top = ticks.at(-1);
  const peak = weeks.reduce((a, b) => (b.count > a.count ? b : a));

  const grid = h('div', { class: 'col-grid', 'aria-hidden': 'true' }, ticks.map((t) => {
    const line = h('span', { class: 'gridline' }, h('span', { class: 'tick' }, fmt(t)));
    line.style.bottom = `${(t / top) * 100}%`;
    return line;
  }));
  let lastMonth = -1;
  const cols = weeks.map((w) => {
    const bar = h('span', { class: 'col-bar series-1' });
    bar.style.height = `${(w.count / top) * 100}%`;
    const label = `Week starting ${formatDate(w.week)}`;
    const month = w.week.getUTCMonth();
    const xLabel = month !== lastMonth ? shortDate(w.week) : '';
    lastMonth = month;
    return h('div', { class: 'col', tabindex: '0', role: 'listitem', 'aria-label': `${label}: ${fmt(w.count)} concerns`, ...tip(fmt(w.count), label) },
      w === peak && w.count ? h('span', { class: 'col-value' }, fmt(w.count)) : null,
      bar,
      h('span', { class: 'col-x', 'aria-hidden': 'true' }, xLabel));
  });
  return h('figure', { class: 'chart', 'data-testid': testid },
    h('figcaption', {}, title),
    h('div', { class: 'col-chart' }, grid, h('div', { class: 'cols', role: 'list' }, cols)),
    tableView(title, ['Week starting', 'Concerns'], weeks.map((w) => [formatDate(w.week), fmt(w.count)])));
}

/**
 * One tooltip for a whole view: shows the value (strong) then the label for
 * whichever element with data-tip-value is hovered or focused.
 */
export function attachTooltip(root) {
  const box = h('div', { class: 'tooltip', 'aria-hidden': 'true', 'data-testid': 'tooltip' });
  box.hidden = true;
  root.append(box);
  const show = (e) => {
    const el = e.target.closest?.('[data-tip-value]');
    if (!el || !root.contains(el)) { box.hidden = true; return; }
    box.replaceChildren(h('strong', {}, el.dataset.tipValue), ' ', h('span', {}, el.dataset.tipLabel));
    box.hidden = false;
    const r = el.getBoundingClientRect();
    const base = root.getBoundingClientRect();
    box.style.left = `${Math.max(0, r.left - base.left + r.width / 2)}px`;
    box.style.top = `${r.top - base.top}px`;
  };
  const hide = () => { box.hidden = true; };
  root.addEventListener('pointerover', show);
  root.addEventListener('focusin', show);
  root.addEventListener('pointerleave', hide);
  root.addEventListener('focusout', hide);
  return root;
}
