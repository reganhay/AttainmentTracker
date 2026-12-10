/**
 * "Ready" screen (Stage 3): what the linked data holds, and data-quality flags.
 * Shows counts, sheet names and Excel row numbers only: never names,
 * candidate numbers or notes, so it is safe to show on a shared screen.
 */
import { h } from './dom.js';
import { formatDate } from '../ingest/values.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Technologies rows 4, 9 and 2 more" */
function where(model, ids, max = 6) {
  const bySheet = new Map();
  for (const id of ids) {
    const c = model.byId.get(id);
    if (c) (bySheet.get(c.department) ?? bySheet.set(c.department, []).get(c.department)).push(c.excelRow);
  }
  return [...bySheet].map(([sheet, rows]) => {
    const shown = rows.slice(0, max).join(', ');
    const more = rows.length > max ? ` and ${rows.length - max} more` : '';
    return `${sheet} ${rows.length === 1 ? 'row' : 'rows'} ${shown}${more}`;
  }).join('; ');
}

/** Data-quality items for the list: { level, text, testid }. */
export function qualityItems(model) {
  const q = model.quality;
  const items = [];
  if (q.nameMismatches.length) {
    const rows = q.nameMismatches.flatMap((m) => m.rowIds);
    items.push({ level: 'warning', testid: 'flag-names', text: `${plural(q.nameMismatches.length, 'candidate number')} ${q.nameMismatches.length === 1 ? 'has' : 'have'} more than one name (${where(model, rows)}). The most common name is shown; check the spelling in the workbook.` });
  }
  if (q.duplicates.length) {
    items.push({ level: 'warning', testid: 'flag-duplicates', text: `${plural(q.duplicates.length, 'row')} ${q.duplicates.length === 1 ? 'is an exact copy' : 'are exact copies'} of another row (${where(model, q.duplicates.map((x) => x.id))}). ${q.duplicates.length === 1 ? 'It is' : 'They are'} still counted.` });
  }
  if (q.outsideSession.length) {
    items.push({ level: 'warning', testid: 'flag-session', text: `${plural(q.outsideSession.length, 'date')} ${q.outsideSession.length === 1 ? 'is' : 'are'} outside the ${q.session.label} session (${where(model, q.outsideSession)}).` });
  }
  if (q.future.length) {
    items.push({ level: 'warning', testid: 'flag-future', text: `${plural(q.future.length, 'date')} ${q.future.length === 1 ? 'is' : 'are'} in the future (${where(model, q.future)}).` });
  }
  if (q.unlinked.length) {
    items.push({ level: 'warning', testid: 'flag-unlinked', text: `${plural(q.unlinked.length, 'row')} ${q.unlinked.length === 1 ? 'has' : 'have'} something entered but no valid candidate number, so ${q.unlinked.length === 1 ? 'it is' : 'they are'} not counted (${where(model, q.unlinked)}). Add the candidate number in the workbook.` });
  }
  if (q.templateRows) {
    items.push({ level: 'info', testid: 'flag-template', text: `${plural(q.templateRows, 'unused template row')} skipped: no candidate number and nothing entered yet.` });
  }
  if (q.missingDates.length) {
    items.push({ level: 'info', testid: 'flag-dates', text: `${plural(q.missingDates.length, 'row')} ${q.missingDates.length === 1 ? 'has' : 'have'} a missing or unreadable date, or a year that can't be right (such as 206 for 2026), and will not appear on timelines or in date filters (${where(model, q.missingDates)}).` });
  }
  if (!items.length) items.push({ level: 'ok', testid: 'flag-none', text: 'No data-quality problems found.' });
  return items;
}

/**
 * @param {{ model: ReturnType<import('../model/index.js').buildModel>, summary: ReturnType<import('../model/index.js').modelSummary>, onBack: () => void, onOpen: () => void }} o
 */
export function renderReadyScreen({ model, summary, onBack, onOpen }) {
  const s = summary;
  const dates = model.concerns.filter((c) => c.date).map((c) => c.date.getTime());
  const range = dates.length ? `${formatDate(new Date(Math.min(...dates)))} to ${formatDate(new Date(Math.max(...dates)))}` : null;
  const tile = (value, label, testid) => h('div', { class: 'tile', 'data-testid': testid },
    h('span', { class: 'tile-value' }, String(value)), h('span', { class: 'tile-label' }, label));

  const items = qualityItems(model);
  const problems = items.filter((it) => it.level === 'warning').length;
  return h('section', { class: 'card', 'aria-labelledby': 'ready-heading', 'data-testid': 'ready' },
    h('div', { class: 'card-head' },
      h('h2', { id: 'ready-heading', tabindex: '-1' }, 'Ready'),
      h('button', { type: 'button', class: 'link', onclick: onBack }, 'Back to header rows'),
    ),
    h('p', { 'data-testid': 'ready-summary' }, `${s.concerns} concern rows from ${plural(s.departments, 'sheet')}.`),
    h('div', { class: 'tiles' },
      tile(s.pupils, 'pupils', 'tile-pupils'),
      tile(s.multiDepartmentPupils, 'pupils with concerns in more than one department', 'tile-multi'),
      tile(s.threePlusDepartmentPupils, 'in three or more departments', 'tile-three'),
      tile(s.awaitingPt, 'concerns awaiting PT action', 'tile-awaiting'),
    ),
    h('div', { class: 'open-dashboard-row' },
      h('button', { type: 'button', id: 'open-dashboard', class: 'primary huge', 'data-testid': 'open-dashboard', onclick: onOpen }, 'Open dashboard')),
    range ? h('p', { class: 'muted small', 'data-testid': 'ready-range' },
      `Concerns dated ${range}${model.quality.session ? ` (session ${model.quality.session.label})` : ''}.`) : null,
    // Hidden until opened: the same list is on the dashboard's Data check tab.
    h('details', { class: 'report quality-details', 'data-testid': 'quality-details' },
      h('summary', {}, 'Data quality: ', problems ? `${plural(problems, 'thing')} to check in the workbook` : 'no problems found'),
      h('ul', { 'data-testid': 'quality' },
        items.map((it) => h('li', { class: `report-${it.level}`, 'data-testid': it.testid }, it.text))),
      h('p', { class: 'muted small' }, 'You can also read this on the dashboard\'s Data check tab, with what was read from each sheet.')),
  );
}
