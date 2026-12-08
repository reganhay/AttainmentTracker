import { describe, expect, it } from 'vitest';
import { followUpGroups, sortPupils, teacherSummary, waitBand } from '../../src/dashboard/aggregate.js';
import { applyFilters, emptyFilters, filterOptions } from '../../src/dashboard/filters.js';

const d = (y, m, day) => new Date(Date.UTC(y, m - 1, day));
const row = (id, o) => ({ id, department: 'Languages', excelRow: 1, ...o });

describe('reading the data across the dashboard', () => {
  it('puts waits into bands: under 2 weeks, 2 to 4 weeks, 4 weeks or more', () => {
    expect([0, 13, 14, 27, 28, 200, null].map(waitBand)).toEqual(['new', 'new', 'mid', 'mid', 'old', 'old', 'nodate']);
  });

  it('groups follow-up by department, the longest wait first', () => {
    const rows = [
      row('a', { department: 'Languages', daysWaiting: 5 }),
      row('b', { department: 'Technologies', daysWaiting: 40 }),
      row('c', { department: 'Languages', daysWaiting: 20 }),
      row('d', { department: 'Technologies', daysWaiting: null }),
    ];
    const g = followUpGroups(rows);
    expect(g.map((x) => x.department)).toEqual(['Technologies', 'Languages']);
    expect(g[0]).toMatchObject({ oldestDays: 40, bands: { old: 1, nodate: 1 } });
    expect(g[1]).toMatchObject({ oldestDays: 20, bands: { new: 1, mid: 1 } });
  });

  it("gathers a teacher's concerns by pupil, most concerns first", () => {
    const rows = [
      row('1', { teacher: 'J Lyons', candidateNumber: 'P1', surname: 'Bee', date: d(2026, 10, 2) }),
      row('2', { teacher: 'J Lyons', candidateNumber: 'P2', surname: 'Aye', date: d(2026, 9, 1) }),
      row('3', { teacher: 'J Lyons', candidateNumber: 'P1', surname: 'Bee', date: d(2026, 9, 5) }),
      row('4', { teacher: 'H Lawson', candidateNumber: 'P2', surname: 'Aye', date: d(2026, 9, 9) }),
    ];
    const s = teacherSummary(rows, 'J Lyons');
    expect(s.concerns.map((c) => c.id)).toEqual(['2', '3', '1']);
    expect(s.pupils.map((p) => [p.candidateNumber, p.rows.map((c) => c.id)])).toEqual([['P1', ['3', '1']], ['P2', ['2']]]);
  });

  it('sorts pupils by any column, blanks last', () => {
    const p = (cn, o) => ({ candidateNumber: cn, concernCount: 1, departments: ['A'], awaitingPt: 0, lastDate: null, ...o });
    const list = [p('1', { surname: 'Cole', concernCount: 3 }), p('2', { surname: 'Ash', lastDate: d(2026, 11, 1) }), p('3', { surname: 'Bell', lastDate: d(2026, 12, 1), awaitingPt: 2 })];
    expect(sortPupils(list, 'name', 'asc').map((x) => x.surname)).toEqual(['Ash', 'Bell', 'Cole']);
    expect(sortPupils(list, 'latest', 'desc').map((x) => x.surname)).toEqual(['Bell', 'Ash', 'Cole']);
    expect(sortPupils(list, 'latest', 'asc').map((x) => x.surname)).toEqual(['Ash', 'Bell', 'Cole']);
    expect(sortPupils(list, 'awaiting', 'desc')[0].surname).toBe('Bell');
    expect(sortPupils(list, 'concerns', 'desc')[0].surname).toBe('Cole');
  });

  it('filters by teacher action and PT action, in the fixed order of their lists', () => {
    const rows = [
      row('1', { teacherAction: 'Referred to Guidance', ptActionLabel: 'Awaiting PT' }),
      row('2', { teacherAction: 'Home Contacted', ptActionLabel: 'Learner conversation' }),
    ];
    expect(applyFilters(rows, { ...emptyFilters(), ptActionLabel: 'Awaiting PT' }).map((c) => c.id)).toEqual(['1']);
    expect(applyFilters(rows, { ...emptyFilters(), teacherAction: 'Home Contacted' }).map((c) => c.id)).toEqual(['2']);
    const o = filterOptions(rows, emptyFilters());
    expect(o.teacherAction.map((x) => x.value)).toEqual(['Home Contacted', 'Referred to Guidance']);
    expect(o.ptActionLabel.at(-1).value).toBe('Awaiting PT');
  });
});
