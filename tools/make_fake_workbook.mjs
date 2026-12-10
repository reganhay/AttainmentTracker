#!/usr/bin/env node
/**
 * Fake attainment-log workbook generator.
 *
 * Builds workbooks with the same structure as the school's attainment log,
 * filled with made-up pupils. Used for development and automated tests so
 * that real pupil data is never needed in the repository (PLAN.md, rule P7).
 *
 * What it can vary:
 *   - number of department sheets and concerns per sheet
 *   - the header row on each sheet (title row + varying blank/intro rows)
 *   - extra non-department sheets (instructions, lookup lists, class list, and a
 *     blank template that has the full header row but is not a department)
 *   - edge cases: leading-zero / numeric candidate numbers, blank rows,
 *     stray spaces, a name mismatch, a text date, a duplicate row
 *   - hidden sheets (the Lookups sheet is hidden, as it often is in real logs)
 *
 * generateDataset() also returns an "answer key" so tests can check that the
 * dashboard finds the right header rows, sheets, pupils and counts.
 *
 * CLI:
 *   node tools/make_fake_workbook.mjs [--out data/attainment_log_FAKE.xlsx]
 *       [--seed 1] [--departments 3] [--rows 100] [--pupils 80]
 *       [--no-extra-sheets] [--no-edge-cases] [--no-hidden-sheets]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import writeExcelFile from 'write-excel-file/node';

export const HEADERS = [
  'Candidate Number', 'Known As', 'Surname', 'Subject', 'Level',
  'Subject teacher', 'Previous Concern', 'Attainment Concern',
  'Date (Double click cell)', 'Teacher Action', 'Additional Teacher Notes',
  'PT Action', 'Additional PT Notes',
];

export const LEVELS = ['N3', 'N4', 'N5', 'Higher', 'Advanced Higher'];
export const CONCERNS = ['Poor attendance', 'Poor behaviour', 'Poor test results'];

/** Typed-in Attainment Concern wording, as teachers write it (all invented). */
export const TYPED_CONCERNS = [
  'Non-attender', 'non attender', 'Does not attend class', 'Attendance is low.', 'Missed 3 of the last 8 lessons',
  'Disruptive in class', 'Poor behaviour in practical lessons',
  'Poor results in unit test', 'poor N5 skills practice results', 'Prelim result well below target',
  'Homework not handed in', 'Lack of application, poor homework record', 'Coursework deadline missed',
  'Struggling with Higher course', 'Lacking confidence',
  'Mixed attendence, poor test results', 'Needs to see me about folio', 'Parent meeting requested',
];
export const TEACHER_ACTIONS = [
  'Home Contacted', 'Referred to Guidance', 'Supported Study Offered',
  'Change of Level to be Considered', 'Additional Learner Conversation',
  'Other, detail in notes',
];
export const PT_ACTIONS = ['Learner conversation', 'Noted for information', 'All supports exhausted', 'None'];

// The first seven are named after the school's departments (src/ingest/departments.js), some
// with a variant spelling (Sciences, Mathematics) that must still be recognised.
export const DEPARTMENTS = [
  { name: 'Technologies', subjects: ['Business', 'Computing', 'CDT'], teachers: ['A Teacher', 'B Teacher', 'C Teacher', 'D Teacher'] },
  { name: 'Health & Wellbeing', subjects: ['Hospitality', 'Home Economics', 'Physical Education'], teachers: ['E Teacher', 'F Teacher', 'G Teacher', 'H Teacher'] },
  { name: 'Languages', subjects: ['English', 'French', 'Spanish'], teachers: ['I Teacher', 'J Teacher', 'K Teacher'] },
  { name: 'Sciences', subjects: ['Biology', 'Chemistry', 'Physics'], teachers: ['L Teacher', 'M Teacher', 'N Teacher'] },
  { name: 'Mathematics', subjects: ['Mathematics', 'Applications of Maths'], teachers: ['O Teacher', 'P Teacher', 'Q Teacher'] },
  { name: 'Expressive Arts', subjects: ['Art & Design', 'Drama', 'Music'], teachers: ['X Teacher', 'Y Teacher', 'Z Teacher'] },
  { name: 'Humanities', subjects: ['Geography', 'History', 'Modern Studies'], teachers: ['U Teacher', 'V Teacher', 'W Teacher'] },
  // Sheets with the log layout that are NOT departments, so the Stage 5 performance test can build a
  // 10-sheet workbook (it ticks these by hand).
  { name: 'English Extra', subjects: ['English'], teachers: ['R Teacher', 'S Teacher', 'T Teacher'] },
  { name: 'RMPS', subjects: ['RMPS'], teachers: ['AA Teacher', 'AB Teacher'] },
  { name: 'Support for Learning', subjects: ['Study Skills'], teachers: ['AC Teacher', 'AD Teacher'] },
];

/** How many of DEPARTMENTS are named after a real department (and so ticked automatically). */
export const NAMED_DEPARTMENTS = 7;

const FIRST_NAMES = ['Alex', 'Bailey', 'Casey', 'Dana', 'Eden', 'Finley', 'Gray', 'Harper', 'Indy', 'Jordan', 'Kai', 'Logan', 'Morgan', 'Nova', 'Oakley', 'Parker', 'Quinn', 'Reese', 'Sky', 'Taylor', 'Umi', 'Val', 'Wren', 'Xan', 'Yael', 'Zuri'];
const SURNAMES = ['Fakename', 'Testerson', 'Sampleton', 'Mockridge', 'Dummond', 'Placeholt', 'Exampleby', 'Notreal', 'Madeupson', 'Fictionel', 'Pretendy', 'Synthwell'];

const NOTES = {
  'Poor attendance': ['{p}% attendance this term', 'Missed {n} of the last 10 lessons', 'Absent for most of the current topic'],
  'Poor behaviour': ['Repeatedly off task and distracting others', 'Refusing to start work in class', 'Removed from class twice this month'],
  'Poor test results': ['{p}% in recent test', '{p}% in unit assessment', 'Coursework well below expected standard', 'Failed prelim practice paper'],
};
const OTHER_DETAIL = ['Lunchtime catch-up arranged', 'Catch-up work set on Teams', 'Seating plan changed'];
const PT_NOTES = ['Home made aware of progress', 'Guidance looking at change of level', 'Learner placed on department monitoring', 'Supported study place offered', 'Spoke with learner, agreed targets', 'Passed to head of house for conversation with learner'];

/** Small deterministic PRNG so a seed always gives the same workbook. */
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
  };
}

const pad2 = (n) => String(n).padStart(2, '0');
const ukDate = (d) => `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;

function schoolDays(start, end) {
  const days = [];
  for (let d = new Date(start); d <= end; d = new Date(d.getTime() + 86400000)) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) days.push(d);
  }
  return days;
}

/**
 * Build the fake dataset and its answer key (no file I/O).
 */
export function generateDataset({
  seed = 1,
  departments = 3,
  rowsPerSheet = 100,
  pupils = 80,
  headerRows = null, // optional array: header row (1-based) for each department sheet
  extraSheets = true,
  hiddenSheets = ['Lookups'], // names of sheets to mark hidden in Excel
  edgeCases = true,
  year = 2026,
  templateRows = 0, // unused rows after the data, as a template prepared for teachers: #N/A name lookups, nothing entered
  typedConcerns = false, // Attainment Concern typed in by teachers (varied wording, often blank) instead of the fixed list
} = {}) {
  const rng = makeRng(seed);
  const depts = DEPARTMENTS.slice(0, Math.max(1, Math.min(departments, DEPARTMENTS.length)));
  const session = `${year}–${String((year + 1) % 100).padStart(2, '0')}`;
  const days = schoolDays(new Date(Date.UTC(year, 7, 17)), new Date(Date.UTC(year, 11, 8)));

  // Pupil pool. Candidate numbers are 9-digit strings; with edge cases on,
  // the first pupil's number starts with 0 (Excel would drop it if numeric).
  const used = new Set();
  const pool = [];
  for (let i = 0; i < pupils; i++) {
    let cn;
    do {
      cn = (edgeCases && i === 0)
        ? `0${rng.int(1e7, 1e8 - 1)}`
        : String(rng.int(1e8, 1e9 - 1));
    } while (used.has(cn));
    used.add(cn);
    pool.push({ candidateNumber: cn, knownAs: rng.pick(FIRST_NAMES), surname: rng.pick(SURNAMES) });
  }
  // Some pupils have many concerns: weight selection toward the first third.
  const pickPupil = () => (rng.chance(0.5) ? pool[rng.int(0, Math.floor(pool.length / 3))] : rng.pick(pool));

  const sheets = [];
  const concerns = [];
  const seen = new Set(); // pupil|subject, for "Previous Concern"

  depts.forEach((dept, di) => {
    const headerRow = headerRows?.[di] ?? rng.int(2, 7);
    const pupilLevel = new Map();
    const rows = [];
    for (let r = 0; r < rowsPerSheet; r++) {
      const pupil = pickPupil();
      const subject = rng.pick(dept.subjects);
      const key = `${pupil.candidateNumber}|${subject}`;
      if (!pupilLevel.has(key)) pupilLevel.set(key, rng.pick(LEVELS));
      const concern = typedConcerns ? (rng.chance(0.4) ? null : rng.pick(TYPED_CONCERNS)) : rng.pick(CONCERNS);
      const teacherAction = rng.pick(TEACHER_ACTIONS);
      let note = rng.pick(NOTES[concern] ?? NOTES[CONCERNS[0]]).replace('{p}', rng.int(10, 75)).replace('{n}', rng.int(4, 8));
      if (teacherAction === 'Other, detail in notes') note += `. ${rng.pick(OTHER_DETAIL)}`;
      const date = rng.pick(days);
      const ptAction = rng.chance(0.15) ? null : rng.pick(PT_ACTIONS);
      let ptNote = null;
      if (ptAction && rng.chance(0.6)) {
        ptNote = rng.pick(PT_NOTES);
        if (rng.chance(0.5)) ptNote = `${ukDate(new Date(date.getTime() + rng.int(1, 7) * 86400000))} ${ptNote}`;
      }
      rows.push({
        department: dept.name,
        candidateNumber: pupil.candidateNumber,
        knownAs: pupil.knownAs,
        surname: pupil.surname,
        subject,
        level: pupilLevel.get(key),
        teacher: rng.pick(dept.teachers),
        concern,
        date,
        teacherAction,
        teacherNotes: note,
        ptAction,
        ptNotes: ptNote,
      });
    }
    rows.sort((a, b) => a.date - b.date);
    for (const row of rows) {
      const key = `${row.candidateNumber}|${row.subject}`;
      row.previousConcern = seen.has(key) ? 'Yes' : 'No';
      seen.add(key);
    }
    sheets.push({ name: dept.name, kind: 'department', headerRow, title: `${dept.name} Attainment Log ${session} (FAKE DATA)`, rows, templateRows });
    concerns.push(...rows);
  });

  // Edge cases, recorded in the answer key so tests can check each is handled.
  const edge = {};
  if (edgeCases && sheets.length) {
    const s0 = sheets[0];
    const s1 = sheets[1] ?? sheets[0];
    // (a) candidate number stored as a NUMBER cell (leading zero lost if any)
    s0.rows[1].storeCandidateAsNumber = true;
    edge.numericCandidateNumber = { sheet: s0.name, candidateNumber: s0.rows[1].candidateNumber };
    // (b) leading-zero candidate number present as text
    const lz = pool[0];
    if (!concerns.some((c) => c.candidateNumber === lz.candidateNumber)) {
      Object.assign(s0.rows[2], { candidateNumber: lz.candidateNumber, knownAs: lz.knownAs, surname: lz.surname });
    }
    edge.leadingZeroCandidateNumber = lz.candidateNumber;
    // (c) stray whitespace in a category value
    s0.rows[3].level = ` ${s0.rows[3].level}  `;
    edge.paddedCategory = { sheet: s0.name, index: 3 };
    // (d) same pupil, different spelling of name on another sheet
    const mm = s1.rows[s1.rows.length - 1];
    mm.knownAs = `${mm.knownAs}ie`;
    edge.nameMismatch = { sheet: s1.name, candidateNumber: mm.candidateNumber };
    // (e) date typed as text instead of a real date
    s1.rows[0].dateAsText = true;
    edge.textDate = { sheet: s1.name, value: ukDate(s1.rows[0].date) };
    // (f) exact duplicate row
    s0.rows.splice(5, 0, { ...s0.rows[4] });
    concerns.splice(concerns.indexOf(s0.rows[4]) + 1, 0, s0.rows[5]);
    edge.duplicateRow = { sheet: s0.name };
    // (g) blank rows inside the data block
    s0.blankRowsAfter = [10, 20];
    edge.blankRowsInData = { sheet: s0.name, count: 2 };
  }

  // Non-department sheets that must be detected and excluded by default.
  const others = [];
  if (extraSheets) {
    others.push({
      name: 'Instructions', kind: 'other',
      grid: [
        ['How to use the attainment log (FAKE DATA)'],
        [],
        ['1. Add one row per concern on your department sheet.'],
        ['2. Double click the date cell to enter the date.'],
        ['3. PTs complete the PT Action column.'],
      ],
    });
    others.push({
      name: 'Lookups', kind: 'other',
      grid: [
        ['Level', 'Attainment Concern', 'Teacher Action', 'PT Action'],
        ...Array.from({ length: Math.max(LEVELS.length, TEACHER_ACTIONS.length) }, (_, i) => [
          LEVELS[i] ?? null, CONCERNS[i] ?? null, TEACHER_ACTIONS[i] ?? null, PT_ACTIONS[i] ?? null,
        ]),
      ],
    });
    // Has "Candidate Number" but is NOT an attainment log: detection must
    // need more than one matching column.
    others.push({
      name: 'Class List', kind: 'other',
      grid: [
        ['Candidate Number', 'Known As', 'Surname', 'Reg Class'],
        ...pool.slice(0, 20).map((p, i) => [p.candidateNumber, p.knownAs, p.surname, `S${4 + (i % 3)}${String.fromCharCode(65 + (i % 4))}`]),
      ],
    });
    // A blank template with the full attainment-log header row (as real workbooks often have):
    // it looks like a log, but it is not a department, so it must not be ticked automatically.
    others.push({
      name: 'Template', kind: 'other', hasLogHeader: true,
      grid: [
        ['Attainment Log template (FAKE DATA)'],
        HEADERS,
        ...Array.from({ length: 5 }, () => [null, '#N/A', '#N/A', null, null, null, 'No']),
      ],
    });
  }

  // Interleave: an "other" sheet first, the rest after the departments.
  const sheetOrder = [...(others[0] ? [others[0]] : []), ...sheets, ...others.slice(1)];

  const pupilIds = new Set(concerns.map((c) => c.candidateNumber));
  const deptsByPupil = new Map();
  for (const c of concerns) (deptsByPupil.get(c.candidateNumber) ?? deptsByPupil.set(c.candidateNumber, new Set()).get(c.candidateNumber)).add(c.department);
  const hidden = sheetOrder.map((s) => s.name).filter((n) => hiddenSheets?.includes(n));
  return {
    seed,
    sheets: sheetOrder,
    concerns,
    edgeCases: edge,
    answerKey: {
      sheetNames: sheetOrder.map((s) => s.name),
      departmentSheets: sheets.map((s, i) => ({ name: s.name, headerRow: s.headerRow, rowCount: s.rows.length, named: i < NAMED_DEPARTMENTS })),
      otherSheets: others.map((s) => s.name),
      hiddenSheets: hidden,
      concernCount: concerns.length,
      pupilCount: pupilIds.size,
      multiDepartmentPupils: [...deptsByPupil.values()].filter((d) => d.size > 1).length,
      awaitingPt: concerns.filter((c) => c.ptAction == null).length,
      session,
    },
  };
}

function rowToCells(row) {
  const cn = row.storeCandidateAsNumber
    ? { value: Number(row.candidateNumber), type: Number }
    : { value: row.candidateNumber, type: String };
  const date = row.dateAsText
    ? { value: ukDate(row.date), type: String }
    : { value: row.date, type: Date, format: 'dd/mm/yyyy' };
  return [
    cn, row.knownAs, row.surname, row.subject, row.level, row.teacher,
    row.previousConcern, row.concern, date, row.teacherAction, row.teacherNotes,
    row.ptAction, row.ptNotes,
  ].map((c) => (c && typeof c === 'object' ? c : { value: c ?? null }));
}

/** Convert one department sheet to a 2D grid of cells. */
export function departmentGrid(sheet) {
  const width = HEADERS.length;
  const blank = () => Array(width).fill(null);
  const grid = [];
  grid.push([{ value: sheet.title, fontWeight: 'bold' }, ...Array(width - 1).fill(null)]);
  while (grid.length < sheet.headerRow - 1) grid.push(blank());
  grid.push(HEADERS.map((h) => ({ value: h, fontWeight: 'bold' })));
  sheet.rows.forEach((row, i) => {
    grid.push(rowToCells(row));
    if (sheet.blankRowsAfter?.includes(i)) grid.push(blank());
  });
  // Template rows: the name columns are lookups that show #N/A until a candidate number is typed,
  // and the Previous Concern drop-down is set to "No" in advance.
  for (let i = 0; i < (sheet.templateRows ?? 0); i++) {
    grid.push([null, { value: '#N/A' }, { value: '#N/A' }, null, null, null, { value: 'No' }, ...Array(width - 7).fill(null)]);
  }
  return grid;
}

/** Write a dataset to an .xlsx file. */
export async function writeWorkbook(dataset, outPath) {
  const parts = dataset.sheets.map((s) => ({
    sheet: s.name,
    data: s.kind === 'department'
      ? departmentGrid(s)
      : s.grid.map((r) => r.map((v) => (v == null ? null : { value: v }))),
    columns: s.kind === 'department' ? HEADERS.map((h) => ({ width: Math.max(12, h.length + 2) })) : undefined,
  }));
  mkdirSync(dirname(resolve(outPath)), { recursive: true });
  let bytes = new Uint8Array(await writeExcelFile(parts).toBuffer());
  if (dataset.answerKey.hiddenSheets?.length) bytes = hideSheets(bytes, dataset.answerKey.hiddenSheets);
  writeFileSync(outPath, bytes);
  return outPath;
}

/**
 * Mark sheets as hidden by adding state="hidden" to their <sheet> element in
 * xl/workbook.xml (write-excel-file has no option for this).
 */
export function hideSheets(xlsxBytes, names) {
  const files = unzipSync(xlsxBytes);
  const esc = (n) => n.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let xml = strFromU8(files['xl/workbook.xml']);
  for (const name of names) {
    const quoted = `name="${esc(name)}"`;
    const at = xml.indexOf(quoted);
    const start = at < 0 ? -1 : xml.lastIndexOf('<sheet ', at);
    if (start < 0) throw new Error(`hideSheets: sheet not found: ${name}`);
    xml = `${xml.slice(0, start)}<sheet state="hidden" ${xml.slice(start + 7)}`;
  }
  files['xl/workbook.xml'] = strToU8(xml);
  return zipSync(files);
}

function parseArgs(argv) {
  const opts = { out: 'data/attainment_log_FAKE.xlsx' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => argv[++i];
    if (a === '--out') opts.out = val();
    else if (a === '--seed') opts.seed = Number(val());
    else if (a === '--departments') opts.departments = Number(val());
    else if (a === '--rows') opts.rowsPerSheet = Number(val());
    else if (a === '--pupils') opts.pupils = Number(val());
    else if (a === '--no-extra-sheets') opts.extraSheets = false;
    else if (a === '--no-edge-cases') opts.edgeCases = false;
    else if (a === '--no-hidden-sheets') opts.hiddenSheets = [];
    else if (a === '--template-rows') opts.templateRows = Number(val());
    else if (a === '--typed-concerns') opts.typedConcerns = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else throw new Error(`Unknown option: ${a}`);
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node tools/make_fake_workbook.mjs [--out FILE] [--seed N] [--departments N] [--rows N] [--pupils N] [--no-extra-sheets] [--no-edge-cases] [--no-hidden-sheets] [--template-rows N] [--typed-concerns]');
    return;
  }
  if (!/FAKE/.test(opts.out)) throw new Error('Output file name must contain "FAKE" so it is never mistaken for real data.');
  const ds = generateDataset(opts);
  await writeWorkbook(ds, opts.out);
  console.log(`Wrote ${opts.out}`);
  console.log(JSON.stringify(ds.answerKey, null, 2));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
