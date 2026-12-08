/**
 * Stage 5: friendly errors for files that can't be opened, and the cache
 * that keeps the dashboard quick with large workbooks.
 */
import { describe, expect, it, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import {
  checkFile, checkFileName, friendlyFileError, loadWorkbook, MAX_FILE_BYTES, sniffWorkbook, WorkbookLoadError,
} from '../../src/ingest/loadWorkbook.js';
import { memoLast } from '../../src/dashboard/memo.js';

const OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const utf16 = (s) => [...s].flatMap((ch) => [ch.charCodeAt(0), 0]);

/** A fake OLE2 container, optionally naming an EncryptedPackage stream (as a password-protected .xlsx does). */
function ole2({ encrypted }) {
  const bytes = new Uint8Array(4096);
  bytes.set(OLE2);
  if (encrypted) bytes.set(utf16('EncryptedPackage'), 1024);
  return bytes;
}

const neverCalled = () => { throw new Error('the reader should not be called'); };

describe('friendly errors for files that cannot be opened', () => {
  it("spots Excel's temporary lock file (~$name.xlsx)", () => {
    expect(() => checkFileName('~$Attainment log.xlsx')).toThrow(/temporary file Excel makes/);
    expect(() => checkFileName('Attainment ~$ log.xlsx')).not.toThrow();
  });

  it('says plainly when a workbook is password-protected', async () => {
    await expect(loadWorkbook(ole2({ encrypted: true }), 'log.xlsx', neverCalled)).rejects.toMatchObject({ code: 'PROTECTED', message: expect.stringMatching(/password-protected/) });
    // Without the EncryptedPackage stream it could be either: an old .xls renamed, or protected.
    expect(() => sniffWorkbook(ole2({ encrypted: false }))).toThrow(expect.objectContaining({ code: 'PROTECTED_OR_XLS' }));
  });

  it('rejects a file that is not a zip-based workbook before reading it', async () => {
    await expect(loadWorkbook(strToU8('<html>not a workbook</html>'), 'log.xlsx', neverCalled)).rejects.toMatchObject({ code: 'UNREADABLE' });
    expect(() => sniffWorkbook(zipSync({ 'a.txt': strToU8('x') }))).not.toThrow();
  });

  it('explains a file that is open in Excel or has moved', () => {
    const locked = Object.assign(new Error('The requested file could not be read'), { name: 'NotReadableError' });
    expect(friendlyFileError(locked)).toMatchObject({ code: 'NOT_READABLE', message: expect.stringMatching(/open in Excel/) });
    expect(friendlyFileError(Object.assign(new Error('gone'), { name: 'NotFoundError' })).code).toBe('NOT_READABLE');
    expect(friendlyFileError(new TypeError('x')).code).toBe('UNKNOWN');
    const own = new WorkbookLoadError('mine', 'EMPTY');
    expect(friendlyFileError(own)).toBe(own);
  });

  it('checks name and size before reading the file', () => {
    expect(() => checkFile({ name: 'log.xlsx', size: 0 })).toThrow(expect.objectContaining({ code: 'EMPTY' }));
    expect(() => checkFile({ name: 'log.xlsx', size: MAX_FILE_BYTES + 1 })).toThrow(expect.objectContaining({ code: 'TOO_LARGE' }));
    expect(() => checkFile({ name: 'log.xls', size: 10 })).toThrow(expect.objectContaining({ code: 'XLS' }));
    expect(() => checkFile({ name: 'log.xlsx', size: 2 * 1024 * 1024 })).not.toThrow();
  });

  it('never puts file contents in an error message', async () => {
    const secret = 'Pupil Surname';
    const bytes = strToU8(`${secret} padding`);
    const err = await loadWorkbook(bytes, 'log.xlsx', neverCalled).catch((e) => e);
    expect(err).toBeInstanceOf(WorkbookLoadError);
    expect(err.message).not.toContain('Pupil');
  });
});

describe('memoLast', () => {
  it('reuses the last result while the arguments are the same objects', () => {
    const fn = vi.fn((rows, f) => rows.filter((r) => r > f.min));
    const m = memoLast(fn);
    const rows = [1, 2, 3];
    const f = { min: 1 };
    expect(m(rows, f)).toEqual([2, 3]);
    expect(m(rows, f)).toBe(m(rows, f));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(m(rows, { min: 1 })).toEqual([2, 3]); // a new object: worked out again
    expect(m([...rows], { min: 2 })).toEqual([3]);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(m(rows, 'a')).not.toBe(m(rows, 'b'));
  });
});
