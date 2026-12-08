import { describe, it, expect } from 'vitest';
import { checkFiles, CANDIDATE_NUMBER_PATTERN, ALLOW_MARKER } from '../../tools/privacy_check.mjs';

const files = (map) => [Object.keys(map), (p) => Buffer.from(map[p])];
// Built at runtime so this test file itself never contains a 9-digit literal.
const nine = '4' + '9'.repeat(8);

describe('privacy check: blocked file types', () => {
  it.each([
    'attainment_log.xlsx', 'data/attainment_log.xlsx', 'export.csv', 'old.xls',
    'book.xlsm', 'book.ods', 'pupils.tsv', 'cache.sqlite', 'store.db',
    'tests/fixtures/real_log.xlsx', // fixture folder but no FAKE in name
    'tests/fixtures/nested/attainment_FAKE.xlsx', // nested folder not allowed
    'docs/attainment_log_FAKE.xlsx', // FAKE but outside the fixtures folder
    'tests/fixtures/attainment_FAKE.csv', // only .xlsx fixtures allowed
    'UPPER.XLSX',
  ])('blocks %s', (path) => {
    const problems = checkFiles([path], () => Buffer.from('PK'));
    expect(problems).toHaveLength(1);
    expect(problems[0].path).toBe(path);
  });

  it('allows clearly named fake fixtures', () => {
    expect(checkFiles(['tests/fixtures/attainment_log_FAKE.xlsx'], () => Buffer.from('PK'))).toEqual([]);
  });
});

describe('privacy check: candidate numbers in text', () => {
  it('flags a 9-digit number with its line number', () => {
    const problems = checkFiles(...files({ 'notes.md': `hello\npupil ${nine} here\n` }));
    expect(problems).toEqual([expect.objectContaining({ path: 'notes.md', line: 2 })]);
  });

  it('flags numbers in quotes, commas and with leading zeros', () => {
    for (const text of [`"${nine}"`, `${nine},Name`, `id=0${nine.slice(1)}`]) {
      expect(CANDIDATE_NUMBER_PATTERN.test(text), text).toBe(true);
    }
  });

  it('ignores shorter / longer numbers, decimals and hashes', () => {
    for (const text of ['12345678', '1234567890', '3.141592653', `abc${nine}def`, 'sha512-AbC123456789xyz']) {
      expect(CANDIDATE_NUMBER_PATTERN.test(text), text).toBe(false);
    }
  });

  it('respects the allow marker on the same line', () => {
    expect(checkFiles(...files({ 'a.js': `const x = ${nine}; // ${ALLOW_MARKER}` }))).toEqual([]);
  });

  it('skips binary files and package-lock.json', () => {
    const bin = Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(nine)]);
    expect(checkFiles(['img.png'], () => bin)).toEqual([]);
    expect(checkFiles(...files({ 'package-lock.json': nine }))).toEqual([]);
  });
});
