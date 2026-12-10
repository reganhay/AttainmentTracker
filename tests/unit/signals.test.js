import { describe, expect, it } from 'vitest';
import { HEADERS } from '../../tools/make_fake_workbook.mjs';
import { autoMapColumns } from '../../src/ingest/headers.js';
import { combineSheets } from '../../src/model/concerns.js';
import {
  addFlags, groupSignals, isEscalated, repeatIds, sortDepartments, trendEnd,
} from '../../src/dashboard/signals.js';

// Fake candidate numbers built at runtime so no 9-digit literal sits in the source.
const cn = (n) => `1${String(n).padStart(8, '0')}`;
const d = (y, m, day) => new Date(Date.UTC(y, m - 1, day));
const MAPPING = autoMapColumns(HEADERS).mapping;
// Columns: 0 CN, 1 Known As, 2 Surname, 3 Subject, 4 Level, 5 Teacher, 6 Previous, 7 Concern, 8 Date, 9 Teacher action, 10 notes, 11 PT action, 12 notes
const raw = (over = {}) => {
  const base = [cn(1), 'Alex', 'Fakename', 'Computing', 'N5', 'A Teacher', 'No', 'Poor attendance', d(2026, 11, 30), 'Home Contacted', null, 'Learner conversation', null];
  for (const [i, v] of Object.entries(over)) base[i] = v;
  return base;
};
const sheet = (name, rows) => ({ name, data: [HEADERS, ...rows], headerIndex: 0, mapping: MAPPING });
const TODAY = d(2026, 12, 10);

// Science: a backlog (2 concerns waiting 4+ weeks), rising, escalating. Maths: quiet. Languages: one concern.
const rows = combineSheets([
  sheet('Science', [
    raw({ 0: cn(1), 8: d(2026, 10, 1), 11: null }), // waiting 70 days
    raw({ 0: cn(2), 8: d(2026, 11, 1), 11: null }), // waiting 39 days
    raw({ 0: cn(3), 8: d(2026, 11, 20), 11: null }), // waiting 20 days
    raw({ 0: cn(4), 8: d(2026, 12, 8), 11: null }), // waiting 2 days
    ...Array.from({ length: 6 }, (_, i) => raw({ 0: cn(10 + i), 8: d(2026, 12, 1 + i), 9: 'Referred to Guidance', 7: 'Poor test results' })),
    raw({ 0: cn(10), 8: d(2026, 12, 7), 11: 'All supports exhausted', 7: 'Poor test results' }), // repeat: same pupil and subject
  ]),
  sheet('Maths', [
    raw({ 0: cn(30), 3: 'Maths', 8: d(2026, 10, 5) }),
    raw({ 0: cn(31), 3: 'Maths', 8: d(2026, 10, 6), 6: 'Yes', 7: 'Poor behaviour' }), // repeat: Previous Concern = Yes
  ]),
  sheet('Languages', [raw({ 0: cn(40), 3: 'French', 8: d(2026, 11, 25) })]),
]);

describe('PT signals', () => {
  it('ends the trend window today, or at the last concern if the log stops earlier', () => {
    expect(trendEnd(rows, TODAY)).toEqual(d(2026, 12, 8));
    expect(trendEnd(rows, d(2026, 12, 5))).toEqual(d(2026, 12, 5));
    expect(trendEnd([], TODAY)).toBeNull();
  });

  it('finds escalated and repeat concerns', () => {
    expect(rows.filter(isEscalated)).toHaveLength(7);
    expect([...repeatIds(rows)].sort()).toEqual(['Maths!3', 'Science!12']);
  });

  it('counts the backlog by wait band, volume, trend, escalation and themes for each department', () => {
    const { groups, school, window } = groupSignals(rows, (c) => [c.department], { today: TODAY, order: ['Science', 'Maths', 'Languages'] });
    expect(groups.map((g) => g.key)).toEqual(['Science', 'Maths', 'Languages']);
    const sci = groups[0];
    expect(sci).toMatchObject({ concerns: 11, pupils: 10, awaiting: 4, bands: { old: 2, mid: 1, new: 1, nodate: 0 }, oldestDays: 70 });
    expect(sci).toMatchObject({ referred: 6, exhausted: 1, escalated: 7, escalatedPct: 64, repeat: 1 });
    expect(sci).toMatchObject({ recent: 9, previous: 1 }); // 11 Nov–8 Dec; 14 Oct–10 Nov has only 1 Nov
    expect(sci.weeks).toHaveLength(8);
    expect(sci.weeks.reduce((a, b) => a + b, 0)).toBe(10); // 1 October is outside the last 8 weeks
    expect(sci.themes[0]).toMatchObject({ key: 'Attendance', total: 4 });
    expect(sci.themes.find((t) => t.key === 'Results & assessments')).toMatchObject({ total: 7, pct: 64 });
    expect(school).toEqual({ concerns: 14, escalated: 7, escalatedPct: 50 });
    expect(window.end).toEqual(d(2026, 12, 8));
    expect(window.recentFrom).toEqual(d(2026, 11, 11));
  });

  it('flags what stands out, in words, and sorts the most flagged first', () => {
    const flagged = addFlags(groupSignals(rows, (c) => [c.department], { today: TODAY, order: ['Science', 'Maths', 'Languages'] }));
    const sci = flagged.find((g) => g.key === 'Science');
    expect(sci.flags.map((f) => f.id)).toEqual(['backlog', 'volume', 'rising']); // 64% is not 1.5 × the school's 50%
    expect(sci.flags[0].text).toBe('2 waiting 4+ weeks for PT action');
    expect(flagged.find((g) => g.key === 'Maths').flags).toEqual([]);
    expect(sortDepartments(flagged, 'signals').map((g) => g.key)).toEqual(['Science', 'Maths', 'Languages']);
    expect(sortDepartments(flagged, 'concerns').map((g) => g.key)).toEqual(['Science', 'Maths', 'Languages']);
    expect(sortDepartments(flagged, 'sheet').map((g) => g.key)).toEqual(['Science', 'Maths', 'Languages']);
  });

  it('flags escalation when a department escalates far more than the school', () => {
    const many = combineSheets([
      sheet('Science', Array.from({ length: 4 }, (_, i) => raw({ 0: cn(i), 9: 'Referred to Guidance' }))),
      sheet('Maths', Array.from({ length: 12 }, (_, i) => raw({ 0: cn(20 + i), 3: 'Maths' }))),
    ]);
    const flagged = addFlags(groupSignals(many, (c) => [c.department], { today: TODAY }));
    expect(flagged.find((g) => g.key === 'Science').flags.map((f) => f.text)).toEqual(['100% escalated (whole school 25%)']);
  });

  it('groups by theme, with the departments each theme is most in', () => {
    const { groups } = groupSignals(rows, (c) => c.themes, { today: TODAY });
    const results = groups.find((g) => g.key === 'Results & assessments');
    expect(results.departments).toEqual([{ key: 'Science', total: 7 }]);
    expect(groups.find((g) => g.key === 'Attendance').departments.map((x) => x.key)).toEqual(['Science', 'Languages', 'Maths']);
  });
});
