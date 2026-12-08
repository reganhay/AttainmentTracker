/**
 * Build the in-memory data model from the confirmed sheets (PLAN.md, Stage 3).
 */
import { combineSheets } from './concerns.js';
import { buildPupilIndex } from './pupils.js';
import { qualityFlags } from './quality.js';

export { AWAITING_PT, LEVEL_ORDER } from './concerns.js';

/**
 * @param {{ name: string, data: unknown[][], headerIndex: number, mapping: Record<string, number|null> }[]} sheets
 * @param {{ session?: object|null, today?: Date }} [opts]
 */
export function buildModel(sheets, opts = {}) {
  const concerns = combineSheets(sheets);
  const byId = new Map(concerns.map((c) => [c.id, c]));
  const pupils = buildPupilIndex(concerns);
  const quality = qualityFlags(concerns, pupils, opts);
  return { concerns, byId, pupils, quality, departments: sheets.map((s) => s.name) };
}

/** Headline counts: numbers only, safe to show anywhere. */
export function modelSummary(model) {
  const ps = [...model.pupils.values()];
  return {
    concerns: model.concerns.length,
    departments: model.departments.length,
    pupils: ps.length,
    multiDepartmentPupils: ps.filter((p) => p.departments.length > 1).length,
    threePlusDepartmentPupils: ps.filter((p) => p.departments.length >= 3).length,
    awaitingPt: model.concerns.filter((c) => c.awaitingPt).length,
  };
}

/** Where a row is, for messages: "Technologies row 14". No cell values. */
export function rowLabel(model, id) {
  const c = model.byId.get(id);
  return c ? `${c.department} row ${c.excelRow}` : id;
}
