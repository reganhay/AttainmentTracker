import { describe, expect, it } from 'vitest';
import { DEPARTMENTS, departmentKey, isDepartmentName, matchDepartment } from '../../src/ingest/departments.js';

describe('department names', () => {
  it('lists the seven departments in one place', () => {
    expect(DEPARTMENTS.map((d) => d.name)).toEqual(['Health & Wellbeing', 'Expressive Arts', 'Humanities', 'Languages', 'Technologies', 'Science', 'Maths']);
  });

  it('matches forgivingly: case, spaces, & / and, plurals and close variants', () => {
    const cases = {
      'Health & Wellbeing': 'Health & Wellbeing', 'health and wellbeing': 'Health & Wellbeing', '  Health  &  Well-being ': 'Health & Wellbeing',
      'EXPRESSIVE ARTS': 'Expressive Arts', 'Expressive Art': 'Expressive Arts', Humanities: 'Humanities', languages: 'Languages',
      Technologies: 'Technologies', Technology: 'Technologies', Science: 'Science', Sciences: 'Science',
      Maths: 'Maths', Math: 'Maths', Mathematics: 'Maths', 'maths ': 'Maths',
    };
    for (const [name, dept] of Object.entries(cases)) expect(matchDepartment(name), name).toBe(dept);
  });

  it('does not match templates, copies or other subjects', () => {
    for (const name of ['Template', 'Copy of Science', 'Science (2)', 'Maths old', 'English', 'Class List', 'Instructions', '', null]) {
      expect(isDepartmentName(name), String(name)).toBe(false);
    }
  });

  it('builds a comparison key', () => {
    expect(departmentKey('Health and Well-being')).toBe('healthandwellbeing');
    expect(departmentKey('Health & Wellbeing')).toBe('healthandwellbeing');
    expect(departmentKey('Sciences')).toBe('science');
  });
});
