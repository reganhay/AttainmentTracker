/**
 * Reads each sheet's visibility (visible / hidden / very hidden) from the
 * workbook's xl/workbook.xml. read-excel-file does not expose this.
 * Only that one small XML file is unzipped; no cell data is touched here.
 */
import { strFromU8, unzipSync } from 'fflate';

const decodeXml = (s) => s
  .replace(/_x([0-9a-fA-F]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&amp;/g, '&');

/**
 * Parse <sheet> elements from workbook.xml.
 * @returns {{ name: string, state: 'visible'|'hidden'|'veryHidden' }[]}
 */
export function parseSheetStates(workbookXml) {
  const out = [];
  const tag = /<(?:\w+:)?sheet\s([^>]*?)\/?>/g;
  let m;
  while ((m = tag.exec(workbookXml))) {
    const attrs = {};
    for (const a of m[1].matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = a[2] ?? a[3];
    if (attrs.name == null) continue;
    const state = attrs.state === 'hidden' || attrs.state === 'veryHidden' ? attrs.state : 'visible';
    out.push({ name: decodeXml(attrs.name), state });
  }
  return out;
}

/**
 * @param {Uint8Array} bytes the .xlsx file
 * @returns {Map<string, string>} sheet name -> state ('visible', 'hidden' or 'veryHidden').
 *   Empty if the file cannot be read (the caller treats every sheet as visible).
 */
export function readSheetStates(bytes) {
  try {
    const files = unzipSync(bytes, { filter: (f) => f.name === 'xl/workbook.xml' });
    const xml = files['xl/workbook.xml'];
    if (!xml) return new Map();
    return new Map(parseSheetStates(strFromU8(xml)).map((s) => [s.name, s.state]));
  } catch {
    return new Map();
  }
}
