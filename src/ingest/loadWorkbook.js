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
 * @param {Uint8Array} bytes the file contents
 * @param {string} fileName used only to check the file type and to show on screen
 * @param {(bytes: Uint8Array) => Promise<{sheet: string, data: unknown[][]}[]>} readExcel
 * @returns {Promise<{ fileName: string, sheets: { name: string, data: unknown[][], hidden: boolean, state: string }[] }>}
 */
export async function loadWorkbook(bytes, fileName, readExcel) {
  checkFileName(fileName);
  if (!bytes || bytes.length === 0) throw new WorkbookLoadError('This file is empty.', 'EMPTY');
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
