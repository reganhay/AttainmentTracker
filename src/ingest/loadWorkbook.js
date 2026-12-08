/**
 * Turns the bytes of a chosen file into in-memory sheets (PLAN.md, Stage 1).
 *
 * Nothing here writes anywhere: the result lives in memory only (rules P2–P4).
 * The spreadsheet reader is passed in so this runs both in the browser and
 * in Node-based unit tests.
 */
import { readSheetStates } from './workbookInfo.js';

export class WorkbookLoadError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'WorkbookLoadError';
    this.code = code;
  }
}

const XLSX_EXTENSIONS = ['xlsx', 'xlsm'];

/** Friendly messages for files that are not .xlsx workbooks. */
export function checkFileName(fileName) {
  if (/^~\$/.test(fileName ?? '')) {
    throw new WorkbookLoadError('This is a temporary file Excel makes while a workbook is open (its name starts with ~$). Choose the workbook itself, the file without ~$ at the start of its name.', 'LOCK_FILE');
  }
  const ext = /\.([^.]+)$/.exec(fileName ?? '')?.[1]?.toLowerCase() ?? '';
  if (XLSX_EXTENSIONS.includes(ext)) return;
  if (ext === 'xls') {
    throw new WorkbookLoadError('This is an old-style Excel file (.xls). Open it in Excel, choose Save As, and save it as an Excel Workbook (.xlsx).', 'XLS');
  }
  if (ext === 'csv') {
    throw new WorkbookLoadError('This is a CSV file. The dashboard needs the attainment log as an Excel Workbook (.xlsx).', 'CSV');
  }
  throw new WorkbookLoadError('Please choose an Excel workbook (.xlsx).', 'NOT_XLSX');
}

export const MAX_FILE_BYTES = 100 * 1024 * 1024;

const ZIP = [0x50, 0x4b];
const OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const startsWith = (bytes, sig) => sig.every((b, i) => bytes[i] === b);

/** True when the bytes contain `text` stored as UTF-16LE (how OLE2 stores stream names). */
function hasUtf16(bytes, text) {
  const pattern = [...text].flatMap((ch) => [ch.charCodeAt(0), 0]);
  outer: for (let i = 0; i <= bytes.length - pattern.length; i++) {
    for (let j = 0; j < pattern.length; j++) if (bytes[i + j] !== pattern[j]) continue outer;
    return true;
  }
  return false;
}

/**
 * Look at the first bytes to explain files that are not really .xlsx
 * workbooks, before the reader gives a vaguer error.
 * A password-protected .xlsx is an OLE2 container holding an "EncryptedPackage" stream.
 */
export function sniffWorkbook(bytes) {
  if (startsWith(bytes, ZIP)) return;
  if (startsWith(bytes, OLE2)) {
    if (hasUtf16(bytes, 'EncryptedPackage')) {
      throw new WorkbookLoadError('This workbook is password-protected, so the dashboard cannot read it. Open it in Excel, remove the password (File, Info, Protect Workbook, Encrypt with Password), save it on your council device and try again.', 'PROTECTED');
    }
    throw new WorkbookLoadError('This file could not be opened. It may be password-protected, or saved in the old .xls format. Remove the password or save it as an Excel Workbook (.xlsx), then try again.', 'PROTECTED_OR_XLS');
  }
  throw new WorkbookLoadError('This file is not a readable Excel workbook. It may be damaged, or it may be a different kind of file renamed to .xlsx. Try opening it in Excel and saving it again.', 'UNREADABLE');
}

/** Map reader errors to messages a teacher can act on. */
export function friendlyReadError(err) {
  const code = err?.code;
  if (code === 'XLS_FILE_NOT_SUPPORTED') {
    return new WorkbookLoadError('This file could not be opened. It may be password-protected, or saved in the old .xls format. Remove the password or save it as an Excel Workbook (.xlsx), then try again.', 'PROTECTED_OR_XLS');
  }
  if (code === 'NO_DATA') return new WorkbookLoadError('This file is empty.', 'EMPTY');
  if (code === 'INVALID_ZIP' || code === 'FILE_NOT_SUPPORTED' || err?.name === 'InvalidSpreadsheetError') {
    return new WorkbookLoadError('This file is not a readable Excel workbook. It may be damaged. Try opening it in Excel and saving it again.', 'UNREADABLE');
  }
  return new WorkbookLoadError('The workbook could not be read. If it is open in Excel, close it and try again.', 'UNKNOWN');
}

/**
 * Errors from reading the chosen file itself (before any parsing). Chrome and
 * Edge report NotReadableError when another program has the file locked, or
 * when it was moved, renamed or synced away after being chosen.
 */
export function friendlyFileError(err) {
  if (err instanceof WorkbookLoadError) return err;
  if (err?.name === 'NotReadableError' || err?.name === 'NotFoundError') {
    return new WorkbookLoadError('The file could not be read. It may be open in Excel or another program, or it may have been moved or renamed. Close it in Excel, then choose it again.', 'NOT_READABLE');
  }
  return new WorkbookLoadError('The workbook could not be read. If it is open in Excel, close it and try again.', 'UNKNOWN');
}

/** Checks that need only the file's name and size, before reading it. */
export function checkFile({ name, size }) {
  checkFileName(name);
  if (size === 0) throw new WorkbookLoadError('This file is empty.', 'EMPTY');
  if (size > MAX_FILE_BYTES) {
    throw new WorkbookLoadError(`This file is too large to be an attainment log (${Math.round(size / 1048576)} MB; the limit is ${MAX_FILE_BYTES / 1048576} MB). Check you chose the right file.`, 'TOO_LARGE');
  }
}

/**
 * @param {Uint8Array} bytes the file contents
 * @param {string} fileName used only to check the file type and to show on screen
 * @param {(bytes: Uint8Array) => Promise<{sheet: string, data: unknown[][]}[]>} readExcel
 * @returns {Promise<{ fileName: string, sheets: { name: string, data: unknown[][], hidden: boolean, state: string }[] }>}
 */
export async function loadWorkbook(bytes, fileName, readExcel) {
  checkFileName(fileName);
  if (!bytes || bytes.length === 0) throw new WorkbookLoadError('This file is empty.', 'EMPTY');
  sniffWorkbook(bytes);
  let raw;
  try {
    raw = await readExcel(bytes);
  } catch (err) {
    throw friendlyReadError(err);
  }
  const states = readSheetStates(bytes);
  const sheets = raw.map(({ sheet, data }) => {
    const state = states.get(sheet) ?? 'visible';
    return { name: sheet, data: data ?? [], hidden: state !== 'visible', state };
  });
  if (sheets.length === 0) throw new WorkbookLoadError('This workbook has no sheets.', 'NO_SHEETS');
  return { fileName, sheets };
}
