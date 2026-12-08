# Attainment Tracker Dashboard: Development Plan

## 1. Purpose

A tool that:

1. opens a school attainment-log workbook (`.xlsx`),
2. lets the user **exclude** the sheets (departments) they don't need,
3. asks the user to **confirm the header row** for each remaining sheet,
4. builds an **interactive dashboard** that links the records across departments by pupil.

Example: a Principal Teacher of Technologies loads only the *Technologies* sheet. A DHT or Guidance teacher loads every sheet to see pupils with concerns across several departments.

---

## 2. Data protection rules (non-negotiable)

These rules apply at every stage. A change that breaks one of them is not merged.

| # | Rule | How it is enforced |
|---|------|--------------------|
| P1 | Pupil data is **never committed** to this repository. | `.gitignore` blocks all spreadsheet and data formats. A pre-commit hook and a CI check reject any `.xlsx/.xls/.csv/...` file and scan for 9-digit candidate numbers. |
| P2 | Pupil data **never leaves the council device**. | The app runs entirely on the device. No server, no cloud upload, no analytics or telemetry, no external CDN calls (all libraries bundled). A Content-Security-Policy blocks network requests. |
| P3 | The app **stores no personal data** itself. | Data is held **in memory only** while the dashboard is open. No localStorage, IndexedDB, cookies, cache files or logs. Closing the window clears it. |
| P4 | Data is only accessed **through the dashboard**. | The app writes no intermediate or "cleaned" copies of the data. |
| P5 | Saved **settings contain no personal data**. | The only thing that can be saved is a settings profile (excluded sheet names and header row numbers). It is checked before saving to confirm it holds no cell values. |
| P6 | Exports are opt-in and limited. | Phase 1 has no export. Any later export (e.g. printing a pupil profile) is a deliberate, on-screen user action with a warning. |
| P7 | Development and tests use **synthetic data only**. | A generator script builds fake workbooks in the same structure at test time. Real files and the supplied example file are not committed. |

---

## 3. Source data: what the example shows

The example workbook (`attainment_log_FAKE.xlsx`, **not committed**) has one sheet per faculty:

| Sheet | Subjects seen |
|---|---|
| Technologies | Business, Computing, CDT |
| Health & Wellbeing | Hospitality, Home Economics, Physical Education |
| Languages | French, German, Spanish |

**Layout of every sheet**

- Row 1: a title, e.g. `Technologies Attainment Log 2026–27`
- Row 2: blank
- Row 3: the **header row** (in the example; this changes from sheet to sheet in real files, so the user confirms it)
- Rows below: one row per **concern raised** (not one row per pupil)

**Columns (identical on every sheet)**

| Column | Type | Values in example | Notes |
|---|---|---|---|
| Candidate Number | text (9 digits) | e.g. `495931034` | **Join key across sheets.** Stored as text. Leading zeros must be kept. |
| Known As | text | | Personal data |
| Surname | text | | Personal data |
| Subject | category | 9 subjects | |
| Level | category | N3, N4, N5, Higher, Advanced Higher | Ordered |
| Subject teacher | text | e.g. `J Duncan` | |
| Previous Concern | Yes / No | | |
| Attainment Concern | category | Poor attendance, Poor behaviour, Poor test results | |
| Date (Double click cell) | date | Aug–Dec 2026 | Header text includes the hint "(Double click cell)". Match it loosely. |
| Teacher Action | category | Home Contacted, Referred to Guidance, Supported Study Offered, Change of Level to be Considered, Additional Learner Conversation, Other, detail in notes | |
| Additional Teacher Notes | free text | | May contain sensitive detail |
| PT Action | category or **blank** | Learner conversation, Noted for information, All supports exhausted, None | Blank means a PT has **not yet responded** (44 of 300 rows in the example). |
| Additional PT Notes | free text or blank | | Sometimes starts with a date, e.g. `22/08/2026 ...` |

**How the data links together**

- 300 concerns from 72 pupils in the example. 58 of those pupils appear in **more than one department**, with up to 10 concerns each.
- Candidate Number is the key. Name is consistent for each number, but the app will flag any mismatch rather than assume.

---

## 4. Proposed technical approach

**Recommendation: a single, self-contained offline web page (`AttainmentDashboard.html`).**

- It opens by double-clicking in Edge or Chrome on a council laptop. **Nothing to install**, no admin rights needed.
- The workbook is read **in the browser's memory** using a bundled spreadsheet library (SheetJS). Charts use a bundled library (e.g. Chart.js). There are no network calls.
- Closing the tab discards everything (rules P2–P4).
- The source code lives in `src/`. A build step inlines it into one HTML file for distribution.
- Tests: unit tests (Vitest) and end-to-end browser tests (Playwright) running against **synthetic** workbooks.

*Alternative:* a Python + Streamlit app running on `localhost`. It is easier to extend with analysis, but it needs Python installed on each device, which council IT may not allow. See question Q1.

**Proposed repository layout**

```
AttainmentTracker/
├── PLAN.md                  ← this document
├── README.md                ← how to use; data-protection summary
├── .gitignore               ← blocks all data files
├── .githooks/pre-commit     ← rejects data files / candidate numbers
├── src/
│   ├── ingest/              ← read workbook, sheet list, header detection
│   ├── model/               ← normalise rows, join pupils, validation
│   ├── views/               ← wizard screens + dashboard tabs
│   └── main.js
├── tools/
│   └── make_fake_workbook.(js|py)  ← synthetic data generator
├── tests/
│   ├── unit/
│   └── e2e/
└── dist/AttainmentDashboard.html   ← built single file (release only)
```

---

## 5. Development stages

Each stage ends with something working that can be demonstrated and tested using synthetic data only.

### Stage 0: Foundations and safeguards
- Repo skeleton, README, licence, `.gitignore` (done).
- Pre-commit hook and CI workflow that fail on any spreadsheet or data file, or on 9-digit numbers in committed text.
- **Synthetic data generator**: builds workbooks with the same structure, a configurable number of sheets, **different header rows on each sheet**, extra title rows, blank rows, and edge cases (leading-zero candidate numbers, numeric-typed candidate numbers, blank PT Action, mismatched names).
- Build tooling that produces one HTML file. CSP meta tag and a "no network" test.

**Done when:** the hook blocks a test `.xlsx`, the generator produces a workbook, and an empty page builds and opens offline.

### Stage 1: Load the workbook and choose sheets
- File picker plus drag-and-drop. The file is read into memory only.
- Lists every sheet with its row count and title cell (row 1), plus a **hidden-sheet** indicator.
- The user **ticks the sheets to exclude** (or include). Shortcut buttons: "Select all" and "Only my department".
- Clear on-screen notice: *"Data stays on this device and is cleared when you close this window."*

**Done when:** a synthetic workbook loads and the user can exclude sheets. Unit tests cover the sheet listing.

### Stage 2: Header row identification and validation (per sheet)
- For each included sheet, show a preview of the first ~15 rows, with **names masked** by default.
- **Auto-suggest** the header row: the first row whose cells match the expected column names (e.g. contains "Candidate Number"). The user **confirms or picks a different row** by clicking it.
- Column matching is tolerant: ignores case, extra spaces and suffixes like "(Double click cell)". If an expected column is missing, the user maps it from a drop-down.
- Validation report for each sheet: rows read, blank rows skipped, bad dates, unknown category values, candidate numbers that aren't 9 digits.
- Optional: save a **settings profile** (sheet exclusions, header rows, column mappings) as a small file with **no pupil data**, so next time it is one click.

**Done when:** sheets with different header rows load correctly. Header detection is unit-tested, including tricky cases.

### Stage 3: Data model and linking
- Combine all included sheets into one in-memory table, adding `Department` (the sheet name) and a stable row id.
- Normalise: candidate number as zero-padded text, dates as dates, trimmed categories, Level as an ordered category, and blank PT Action shown as "Awaiting PT".
- Build a **pupil index**: per candidate number, their name, departments, subjects, concern count, first and last concern date, and concern types.
- Data-quality flags: the same candidate number with different names, duplicate rows, and dates outside the session.

**Done when:** unit tests confirm the joins and counts match the generator's known answers.

### Stage 4: Dashboard v1 (core views)
Global filters at the top: Department, Subject, Level, Teacher, Concern type, Date range, Previous Concern.

1. **Overview**: headline tiles (concerns, pupils, pupils in more than one department, awaiting PT action), concerns per week over time, concerns by department and type.
2. **Departments / Subjects**: concerns by subject × concern type, by level, and by teacher. Teacher Action and PT Action breakdowns.
3. **Pupils**: searchable table of pupils sorted by concern count, with the departments involved. Highlights pupils with concerns in **three or more departments** or repeat concerns.
4. **Pupil profile** (the "linked" view): every concern for one pupil across all departments as a timeline, with teacher and PT actions and notes.
5. **Follow-up list**: concerns with **no PT Action**, oldest first.

- Privacy toggle: **mask names** (show initials or candidate number only) for screen sharing or projecting.

**Done when:** all views work on synthetic data. Playwright end-to-end tests cover the full journey: load, exclude sheets, confirm headers, filter, open a pupil profile.

### Stage 5: Accessibility, usability and performance
- Keyboard navigation, screen-reader labels, colour-blind-safe palette, print-friendly pupil profile.
- Performance target: 10 sheets × 2,000 rows loads in under 3 seconds on a typical council laptop.
- Friendly error messages: wrong file type, password-protected workbook, a file that is open in Excel.

### Stage 6: Release and governance
- Build `AttainmentDashboard.html`. The release includes a checksum and a short user guide.
- Data-protection notes for the school DPO: what the tool does and doesn't do with data, supporting a DPIA if one is needed.
- Pilot with one department, gather feedback, then roll out school-wide.

### Possible later stages (not committed)
- Compare two snapshots of the log (e.g. term 1 vs term 2).
- Aggregate-only export (counts, no names) for reports.
- Configurable category lists for each school year.

---

## 6. Testing strategy

| Level | Tool | Data |
|---|---|---|
| Unit | Vitest | In-memory synthetic rows |
| Integration | Vitest | Generated `.xlsx` files written to a temp folder and deleted after the run |
| End-to-end | Playwright (headless Chromium) | Generated `.xlsx` files |
| Privacy | Custom tests | Assert no network requests, no storage writes, and no data in saved profiles |

---

## 7. Open questions

Answers will be moved into the Decisions log below.

1. **Platform:** Can council devices run Python, or should this be a no-install, browser-only tool (recommended)? Which browser is standard (Edge or Chrome)?
2. **Who uses it:** PTs, DHTs, Guidance, or all staff? Does each user load the whole-school file, or only their own copy?
3. **Columns:** Are the column names exactly the same on every sheet (only the header row position differs), or do some departments add, rename or reorder columns?
4. **Other sheets:** Are there non-department sheets in the real file (e.g. lookup lists, instructions, a pupil list) that should be excluded by default?
5. **Notes:** Should the free-text notes columns appear in the dashboard, or be hidden behind a click (they may contain sensitive detail)?
6. **Exports and printing:** Is any export or print needed (e.g. a pupil profile for a Guidance meeting), or should the tool be view-only?
7. **Saved settings:** Is saving a profile (sheet choices and header rows, no pupil data) useful, or should the user choose every time?
8. **Priority views:** Which dashboard views matter most for the first release?
9. **Fake example file:** It may not be committed. Is it acceptable to commit generated synthetic data, or should test data only ever be created at test time?

## 8. Decisions log

| Date | Decision |
|---|---|
| 2026-12-08 | Pupil data is never committed. Synthetic data only in the repo and tests. |
