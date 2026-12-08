/**
 * Stage 6: release helpers and the documents shipped with a release.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { docPage, fill, packageOf } from '../../tools/release.mjs';

const VALUES = { VERSION: '1.2.3', DATE: '2026-12-08', SHA256: 'ab'.repeat(32), CSP: "default-src 'none'", AUDIT: 'no known vulnerabilities', BUNDLED: 'fflate 0.8.4' };

describe('release helpers', () => {
  it('finds the package a bundled module came from', () => {
    expect(packageOf('/x/node_modules/fflate/esm/browser.js')).toBe('fflate');
    expect(packageOf('C:\\x\\node_modules\\@scope\\pkg\\index.js')).toBe('@scope/pkg');
    expect(packageOf('/x/node_modules/a/node_modules/b/i.js')).toBe('a');
    expect(packageOf('/x/src/main.js')).toBeNull();
  });

  it('fills placeholders and refuses unknown ones', () => {
    expect(fill('v{{VERSION}} on {{DATE}}', VALUES)).toBe('v1.2.3 on 2026-12-08');
    expect(() => fill('{{NOPE}}', VALUES)).toThrow(/NOPE/);
  });

  it('makes offline document pages that load nothing', () => {
    const html = docPage('Guide <test>', '# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n');
    expect(html).toContain("Content-Security-Policy\" content=\"default-src 'none'");
    expect(html).toContain('<title>Guide &lt;test&gt;</title>');
    expect(html).toContain('<table>');
    expect(html).not.toMatch(/<script|<link|https?:\/\//);
  });

  it('the user guide and data-protection notes use only known placeholders', () => {
    for (const f of ['docs/USER_GUIDE.md', 'docs/DATA_PROTECTION.md']) {
      const text = fill(readFileSync(f, 'utf8'), VALUES);
      expect(text).not.toContain('{{');
    }
    expect(readFileSync('docs/USER_GUIDE.md', 'utf8')).toContain('{{SHA256}}');
  });
});
