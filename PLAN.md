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
| P6 | Printing and exports are opt-in and limited. | Nothing is printed or exported automatically. Printing a pupil profile or table (Stages 5 and 5b) is a deliberate on-screen action with a warning that the printout contains personal data. Nothing is written to disk by the app. |
| P7 | Development and tests use **synthetic data only**. | Only clearly fake workbooks are allowed in the repo, and only in `tests/fixtures/` with `FAKE` in the file name (e.g. the supplied `attainment_log_FAKE.xlsx`). The generator script builds further fake workbooks. Real files are never committed. |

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
| Candidate Number | text (9 digits) | e.g. `#########` (9 digits) | **Join key across sheets.** Stored as text. Leading zeros must be kept. |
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

**Confirmed (Q1):** Only some devices (the Technologies build) can run Python, and most users will only view the dashboard. So the dashboard must not need Python. The browser-only page works on every device. Python is used only as an optional development aid (e.g. the fake-data generator) on devices that have it, and never at runtime.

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

### Stage 0: Foundations and safeguards ✅ complete (2026-12-08)
- Repo skeleton, README, licence, `.gitignore` (done). The supplied fake workbook is in `tests/fixtures/` (done).
- Pre-commit hook and CI workflow that fail on any spreadsheet or data file, or on 9-digit numbers in committed text.
- **Synthetic data generator**: builds workbooks with the same structure, a configurable number of sheets, **different header rows on each sheet**, extra title rows, blank rows, and edge cases (leading-zero candidate numbers, numeric-typed candidate numbers, blank PT Action, mismatched names).
- Build tooling that produces one HTML file. CSP meta tag and a "no network" test.

**Done when:** the hook blocks a test `.xlsx`, the generator produces a workbook, and an empty page builds and opens offline.

**Delivered:**
- `tools/privacy_check.mjs`: blocks data files and 9-digit numbers. Used by `.githooks/pre-commit` (enabled by `npm install`) and by CI (`.github/workflows/ci.yml`).
- `tools/make_fake_workbook.mjs`: seeded generator with an answer key. It includes random header rows (2–7), Instructions/Lookups/Class List sheets and seven edge cases.
- Vite + `vite-plugin-singlefile` build → `dist/AttainmentDashboard.html`. The CSP is added at build time.
- 27 unit tests (Vitest) and 3 browser tests (Playwright). The browser tests check: no network requests, no storage, the file is self-contained, and the CSP blocks fetch/XHR/beacon/image requests.

### Stage 1: Load the workbook and choose sheets ✅ complete (2026-12-08)
- File picker plus drag-and-drop. The file is read into memory only.
- Lists every sheet with its row count and title cell (row 1), plus a **hidden-sheet** indicator if the reader library exposes it (to check in Stage 1).
- **Non-department sheets** (lookup lists, instructions, etc.) are detected automatically and **excluded by default**. A sheet counts as a department sheet only if it has a row containing the expected column headers. The user can override either way.
- The user **ticks the sheets to exclude** (or include). Shortcut buttons: "Select all departments" and "Only my department". A department-only file (one sheet) works the same way.
- Clear on-screen notice: *"Data stays on this device and is cleared when you close this window."*

**Done when:** a synthetic workbook loads and the user can exclude sheets. Unit tests cover the sheet listing.

**Delivered:**
- `src/ingest/`: tolerant header matching (`columns.js`), sheet summaries and selection helpers (`sheets.js`), hidden-sheet detection (`workbookInfo.js`) and file loading with friendly errors (`loadWorkbook.js`).
- A sheet is a **department sheet** when one of its first 30 rows has the Candidate Number column and at least 9 of the 13 expected columns. Lookup lists and class lists share a few column names but never pass.
- **Hidden sheets:** read-excel-file does not expose them, so the app reads `xl/workbook.xml` itself with `fflate` (already used inside read-excel-file; now a direct, pinned dependency). Hidden and "very hidden" sheets get a *Hidden* badge.
- The sheet picker shows each sheet's type, suggested header row, row count and title, with "Select all departments" and "Only my department". Ticking a non-department sheet shows a warning. "Close this file" clears everything.
- Friendly errors for .xls, .csv, other files, and damaged or password-protected workbooks.
- The generator now hides the `Lookups` sheet (`--no-hidden-sheets` to turn off) and lists `hiddenSheets` in its answer key.
- 18 new unit tests and 5 new browser tests (file picker, drag and drop, overrides, hidden badge, errors, keyboard focus). The browser tests also confirm no network requests, errors or storage while a workbook is open.

### Stage 2: Header row identification and validation (per sheet) ✅ complete (2026-12-08)
- For each included sheet, show a preview of the first ~15 rows, with **names masked** by default.
- **Auto-suggest** the header row: the first row whose cells match the expected column names (e.g. contains "Candidate Number"). The user **confirms or picks a different row** by clicking it.
- Column matching is tolerant: ignores case, extra spaces and suffixes like "(Double click cell)". If an expected column is missing, the user maps it from a drop-down.
- Validation report for each sheet: rows read, blank rows skipped, bad dates, unknown category values, candidate numbers that aren't 9 digits.
- Optional: save a **settings profile** (sheet exclusions, header rows, column mappings) as a small file with **no pupil data**, so next time it is one click.

**Done when:** sheets with different header rows load correctly. Header detection is unit-tested, including tricky cases.

**Delivered:**
- `src/ingest/headers.js`: header-row suggestion, column mapping, column letters. The first row that passes the department test is suggested with confidence. For a sheet ticked by hand, the row with the most recognised headings is offered as a weaker hint. A sheet with no header row asks the user to pick one.
- `src/ingest/values.js`: candidate numbers (text, numbers, lost leading zeros restored), dates (real, UK text `dd/mm/yyyy`, ISO, Excel serial numbers; US order rejected) and known category values. Stage 3 reuses these.
- `src/ingest/validate.js`: the data check for each sheet: rows read, blank rows skipped, missing columns, candidate-number problems, missing or unreadable dates, and unexpected category values. It reports **Excel row numbers and counts only**, never names or numbers.
- Header screen (`src/views/headerStep.js`): one tab per sheet with its status. Preview of the first 15 rows (more on request), with **Known As and Surname masked** unless "Show names" is ticked. Choose the header row with a radio button or by clicking the row. Every expected column has a drop-down to correct or remove its mapping. Candidate Number is required. Each sheet is confirmed on its own, or "Confirm all suggested rows" confirms the confident ones (sheets ticked by hand must be confirmed individually). Changing a row or mapping un-confirms the sheet.
- **Settings profiles** (`src/settings/profile.js`, rule P5): saved as `attainment-dashboard-settings.json` through the browser's normal download. A profile holds only sheet names, included true/false, header row numbers and column **letters**, not even header text. A strict check runs before saving and when loading, and rejects unknown fields, non-letter columns, bad row numbers and any 9-digit sequence. On loading, a saved header row is confirmed only if it still looks like a header row. Otherwise the sheet is flagged for checking. New sheets and sheets that have gone are listed.
- After all sheets are confirmed, a "Ready" screen shows the number of concern rows. Stages 3–4 take over from there.
- 29 new unit tests (tricky header cases: shifted columns, instruction rows naming columns, lookup rows, a header on row 20, renamed columns, duplicates; values; validation; profiles) and 4 new browser tests (masking, confirming, wrong row, mapping, hand-picked sheet, saving and reloading a profile, rejecting a bad profile).

### Stage 3: Data model and linking ✅ complete (2026-12-08)
- Combine all included sheets into one in-memory table, adding `Department` (the sheet name) and a stable row id.
- Normalise: candidate number as zero-padded text, dates as dates, trimmed categories, Level as an ordered category, and blank PT Action shown as "Awaiting PT".
- Build a **pupil index**: per candidate number, their name, departments, subjects, concern count, first and last concern date, and concern types.
- Data-quality flags: the same candidate number with different names, duplicate rows, and dates outside the session.

**Done when:** unit tests confirm the joins and counts match the generator's known answers.

**Delivered:**
- `src/model/concerns.js`: combines the confirmed sheets into one list of concern rows. Each row gets `department` (the sheet name), its Excel row number and a stable id (`<sheet>!<row>`). Candidate numbers are 9-digit text (lost leading zeros restored), dates are dates (real, UK text or serial), categories use their usual spelling (unknown values are kept as typed, trimmed), Level carries an order (`levelRank`, N3 = 0 … Advanced Higher = 4), and a blank PT Action becomes `awaitingPt` / "Awaiting PT". Notes keep their line breaks.
- `src/model/pupils.js`: the **pupil index**. For each candidate number: the name shown (the most common spelling; every spelling is kept), departments, subjects, concern count, concerns per department, concern types, how many await PT action, first and last concern date, and the row ids. Rows with no usable candidate number are left out of the index and flagged.
- `src/model/quality.js`: data-quality flags. Same candidate number with different names (ignoring capitals), exact duplicate rows (same sheet, every column; both are still counted), dates outside the school session (1 Aug – 31 Jul, worked out from the dates), dates in the future, rows that can't be linked, and missing or unreadable dates.
- `src/model/index.js`: `buildModel()` and `modelSummary()` (headline counts only).
- The **Ready** screen now builds the model and shows pupils, pupils in more than one department, pupils in three or more, concerns awaiting PT action, the date range and session, and the data-quality list. It shows **sheet names, row numbers and counts only**: no names, candidate numbers or notes.
- The generator's answer key now includes `multiDepartmentPupils`, `awaitingPt` and `session`.
- 19 new unit tests. Three generated workbooks (1, 3 and 5 departments, different header rows) are checked pupil by pupil against the generator: concern counts, departments, subjects and first/last dates. The supplied fixture gives 300 concerns, 72 pupils, 58 in more than one department and 44 awaiting PT, as in Section 3. Browser tests check the Ready screen and its flags.

### Stage 4: Dashboard v1 (core views) ✅ complete (2026-12-08)
Global filters at the top: Department, Subject, Level, Teacher, Concern type, Date range, Previous Concern.

1. **Overview**: headline tiles (concerns, pupils, pupils in more than one department, awaiting PT action), concerns per week over time, concerns by department and type.
2. **Departments / Subjects**: concerns by subject × concern type, by level, and by teacher. Teacher Action and PT Action breakdowns. Underneath sits a **whole-sheet table** of every concern row, **including Additional Teacher Notes and Additional PT Notes**. It is sortable, filterable and searchable, and long notes expand on click.
3. **Pupils**: searchable table of pupils sorted by concern count, with the departments involved. Highlights pupils with concerns in **three or more departments** or repeat concerns.
4. **Pupil profile** (the "linked" view): every concern for one pupil across all departments as a timeline. It shows teacher and PT actions and **both notes columns in full**.
5. **Follow-up list**: concerns with **no PT Action**, oldest first.

- Privacy toggle: **mask names** (show initials or candidate number only) and **hide notes**, for screen sharing or projecting.
- The dashboard works the same whether it is given the whole-school file (filtered by department) or a department-only file.

**Proposed build order** (Q8 was undecided; this can be changed after the first demo):
1. Overview, plus the Department filter, which DHTs, PTs and Guidance all need first.
2. Pupil list and pupil profile: the main reason for linking the sheets.
3. Follow-up list (awaiting PT action).
4. Departments / Subjects breakdowns and the whole-sheet table.

**Done when:** all views work on synthetic data. Playwright end-to-end tests cover the full journey: load, exclude sheets, confirm headers, filter, open a pupil profile.

**Delivered:**
- `src/dashboard/filters.js`: the global filters (date range with presets: all, last 7/30/90 days, this session, or custom from/to; then Department, Subject, Level, Teacher, Concern type, Previous concern). Each drop-down lists only values left by the *other* filters, with counts, so choosing a department narrows Subject and Teacher. Undated rows drop out only when a date range is set.
- `src/dashboard/aggregate.js`: headline counts, concerns per week (Monday weeks, empty weeks shown as 0), counts by field split by concern type, the pupil list (with **3+ departments** and **repeat** flags: two or more concerns in one subject, or Previous Concern = Yes), the follow-up list with days waiting, a pupil's timeline, search and sorting.
- `src/views/dashboard.js`: filter bar, **Mask names** (initials only) and **Hide notes** toggles, and four tabs:
  1. **Overview**: tiles (concerns, pupils, pupils in more than one department, awaiting PT), concerns per week, concerns by department and type (select a department bar to filter to it), concerns by type.
  2. **Pupils**: searchable list, most concerns first, filterable to more than one department, three or more departments, or repeat concerns.
  3. **Follow-up**: concerns with no PT action, oldest first, with days waiting and a by-department chart.
  4. **Departments & subjects**: subject × type, level × type, teacher, teacher action and PT action charts, and the **whole-sheet table** with both notes columns (sortable, searchable, 50 rows at a time, long notes expand on click).
  - **Pupil profile**: every concern for the pupil across all departments as a timeline, with teacher and PT actions and both notes in full. Concerns outside the current filters are still shown, dimmed, with a note.
- `src/views/charts.js`: charts are plain HTML and CSS, with **no chart library**. Concern types have fixed colours (palette checked for colour-blind separation; "Other" is grey). Every chart prints its values, has a legend when it shows more than one series, shows a tooltip on hover and keyboard focus, and has a **Show as a table** view.
- Privacy: when names are masked, search no longer matches names; when notes are hidden, search no longer matches notes (so a search can't reveal them). Nothing new is stored, and the browser tests still check for no network requests and no storage.
- Build order: all four views were built together. The order in the plan above can still guide what is refined first after the demo.
- 16 new unit tests (filters, presets, aggregates, pupil flags, follow-up, timeline, search, sorting, masking, chart axis, and department totals checked against the generator). 3 new browser tests: the full journey (load, exclude a sheet, confirm headers, filter by a bar, a drop-down and a date range, search for a pupil, open the profile, mask names and hide notes), the follow-up list and whole-sheet table (paging, expanding a note, sorting, search keeping focus, close file), and a one-department file.

### Stage 5: Accessibility, usability and performance ✅ complete (2026-12-08)
- Keyboard navigation, screen-reader labels, colour-blind-safe palette, print-friendly pupil profile.
- Performance target: 10 sheets × 2,000 rows loads in under 3 seconds on a typical council laptop.
- Friendly error messages: wrong file type, password-protected workbook, a file that is open in Excel.

**Delivered:**
- **Automated accessibility checks:** every screen (load, load error, sheets, header rows, Ready, the four dashboard tabs and a pupil profile) is scanned with axe-core against WCAG 2.1 A and AA in the browser tests (`tests/e2e/accessibility.spec.js`). Fixes it found: faint grey text in the header-row preview (now 5:1 contrast), and chart bars whose spoken name didn't start with their visible label and value.
- **Keyboard:** a *Skip to main content* link; each new screen moves focus to its heading, so screen readers announce where you are; the dashboard tabs follow the ARIA tabs pattern (one Tab stop, then arrow keys, Home and End); opening a pupil profile moves focus to the pupil's name, and *Back* (or Escape) returns focus to the link that opened it; sorting, *Show more*, *Clear filters* and selecting a department bar keep focus in a sensible place instead of losing it.
- **Screen readers:** one live region that is never rebuilt reads changes such as "Showing 40 of 300 concerns" or "12 of 72 pupils" (counts only, never names). The colour-blind-checked palette, printed values and table views from Stage 4 are kept.
- **Printing** (browser print, Ctrl+P): a print layout that drops the filters, toggles, buttons and tooltips, keeps colours on bars and badges, keeps timeline items and table rows whole, and prints long notes in full. Every printout starts with a boxed warning: *"Contains personal data about pupils. Printed <date and time>… Keep it secure… shred it…"*. A **Print** button with a warning before printing is Stage 5b.
- **Performance:** measured with a generated 10-sheet × 2,000-row workbook (`tests/e2e/performance.spec.js`): reading ≈ 0.45 s, linking ≈ 0.13 s, opening the dashboard ≈ 0.08 s (≈ 0.65 s in all); with the CPU slowed 4× (an older laptop) it is ≈ 2.6 s. Filtering ≈ 25 ms. Filter results, charts, the pupil list and table search are now cached until the rows or filters change (`src/dashboard/memo.js`), and search text is prepared once per row. The test fails if reading, linking and opening take 3 s or more. The generator now has 10 departments.
- **Friendly errors** (`src/ingest/loadWorkbook.js`): the file's first bytes are checked before reading. *Password-protected* workbooks are recognised (an OLE2 file holding an `EncryptedPackage` stream) and explained; Excel's temporary *lock file* (`~$name.xlsx`, which appears next to a workbook that is open) is spotted and the user is told to choose the real file; a file that is *open in Excel, moved or renamed* (the browser's NotReadableError) gets its own message; a web page or other file renamed `.xlsx`, empty files and files over 100 MB are explained. Error messages never quote the file's contents. If anything unexpected fails, a plain message says nothing has been saved or sent and offers to reload.
- 7 new unit tests and 6 new browser tests (accessibility scan, keyboard journey, performance, printing a profile, printing a table, errors).

### Stage 6: Release and governance ✅ release prepared (2026-12-08); pilot and roll-out to be run by the school
- Build `AttainmentDashboard.html`. The release includes a checksum and a short user guide.
- Data-protection notes for the school DPO: what the tool does and doesn't do with data, supporting a DPIA if one is needed.
- Pilot with one department, gather feedback, then roll out school-wide.

**Delivered:**
- **Version `1.0.0-pilot.1`** (shown in the dashboard's header), then **`1.0.0-pilot.2`** after the first test run with the real workbook (see the decisions log): template rows skipped, impossible dates flagged, and a new Overview with departments at a glance and concern themes. Then **`1.0.0-pilot.3`**: a clearer pupil profile (see the decisions log). Then **`1.0.0-pilot.4`**: the profile's way of reading the data used across the whole dashboard (see the decisions log). Then **`1.0.0-pilot.5`**: a PT overview for the DHT and simpler loading steps, and **`1.0.0-pilot.6`**: escalation removed, main themes larger (see the decisions log).
- **`npm run release`** runs the unit and browser tests, then `tools/release.mjs`, which: refuses to build from uncommitted changes (`--allow-dirty` makes a clearly marked trial build); runs the privacy check; builds the dashboard and checks it has the Content-Security-Policy and no outside scripts or styles; records which packages are bundled into it (fflate, read-excel-file, worker-f); runs `npm audit` on the runtime dependencies; and writes `release/attainment-dashboard-v<version>/` plus a zip and its checksum:
  - `AttainmentDashboard.html`, `User-Guide.html`, `Data-Protection-Notes.html`, `THIRD-PARTY-LICENCES.txt` (licences of the bundled code), `RELEASE-NOTES.txt` (version, commit, checksum, audit result) and `SHA256SUMS.txt`.
  - The documents are written in Markdown (`docs/USER_GUIDE.md`, `docs/DATA_PROTECTION.md`) and turned into offline, printable pages (with their own CSP) using `marked` (dev only). The version, date, checksum, CSP, bundled packages and audit result are filled in automatically.
- **The build is reproducible:** building the same commit twice gives a byte-identical dashboard, so anyone can check a distributed copy against the source.
- **User guide** (`docs/USER_GUIDE.md`): before you start (council device, the agreed copy, checking the SHA-256 with PowerShell's `Get-FileHash`), opening the workbook, the dashboard tabs, screen sharing, printing safely, closing, keyboard use and troubleshooting.
- **Data-protection notes for the DPO** (`docs/DATA_PROTECTION.md`): summary, purpose, the personal data involved (including free-text notes and staff names), a data-flow diagram, what the tool does not do and how each point is enforced and tested, built-in safeguards, remaining risks with suggested controls (printouts, screens, no time-out, browser extensions, personal devices, altered copies, page file, accuracy, notes), answers to common DPIA questions, technical details and where the evidence is in the test suite. Legal decisions (lawful basis, whether a DPIA is needed) are left to the DPO.
- **Pilot and roll-out plan** (`docs/PILOT.md`): checklist before the pilot, what pilot users should try, a 14-question feedback form (with a reminder never to send pupil data or screenshots), criteria for roll-out, roll-out steps and how to make later updates.
- **GitHub release workflow** (`.github/workflows/release.yml`): pushing a tag `v<version>` that matches `package.json` runs the tests and the release script, then publishes a GitHub release (marked pre-release for versions such as `-pilot.1`) with the zip, its checksum, the dashboard and `SHA256SUMS.txt`. CI also runs the release script on every push so it keeps working.
- 4 new unit tests (`tests/unit/release.test.js`).

**First test run (2026-12-08):** done by the tool owner with the real workbook; the Pupils and Follow-up views were useful, and the problems found are fixed in `1.0.0-pilot.2`.

**Still to do (by the school):** fill in the contacts and the agreed file location in `docs/` (the release script lists any left), share the data-protection notes with the DPO, run the pilot with `docs/PILOT.md`, then release `1.0.0` for roll-out.

### Stage 5b: Print / export (confirmed as a likely need, Q6) ✅ complete (2026-12-08)
- **Print pupil profile** for Guidance meetings, and **print filtered table**. Both use the browser's print dialog, with a personal-data watermark and footer.
- Aggregate-only summary (counts, no names) for reports.
- Every print or export is a deliberate user action with a warning (rule P6).

**Delivered:**
- Three **Print** buttons: **Print profile…** in a pupil profile, **Print these N rows…** above the whole-sheet table, and **Print summary (counts only)…** at the top of the dashboard.
- **Warning first** (`src/views/printDialog.js`): a modal dialog says what the printout contains and how many rows or concerns, asks for it to be kept secure and shredded, and says where a *Save as PDF* copy may go. Focus starts on **Cancel**, Escape cancels, and focus returns to the button. Nothing prints unless the user chooses **Print**. For a profile or table the user can leave out **names** (initials instead) and **notes**; these start from the screen's *Mask names* and *Hide notes* settings, and the screen itself is not changed.
- **Printed reports** (`src/views/printReport.js`) are built just before printing into a container that is hidden on screen, shown instead of the screen in the print layout, and **emptied as soon as printing ends** (rule P3). If a report is somehow left behind, the next Ctrl+P clears it first, so it can never be printed by accident.
  - *Profile*: every concern for the pupil across all departments, with the notes chosen.
  - *Table*: **every** row that matches the filters and search (not just the 50 on screen), in the screen's sort order, with the filters, search and row count stated. It prints **landscape** so all 13 columns fit, and notes print in full.
  - *Summary* (`src/print/summary.js`): headline counts; concerns by department, subject and level, each split by concern type with awaiting PT and pupil counts; by month; teacher action; PT action. **No names, candidate numbers, notes or teacher names.** Values not in the usual category lists are shown as "Other value", so a name typed into an action column can't appear. The warning notes that small numbers can still point to a pupil.
- **Watermark and footer:** personal-data printouts (the profile, the table, and Ctrl+P on any screen) have a faint diagonal **PERSONAL DATA** watermark on every page, a boxed warning at the top, and a footer on every page: *"Contains personal data about pupils. Keep it secure and shred it when no longer needed. Printed <date and time>."* with *Page X of Y* (CSS page margin boxes, Chrome and Edge 131+). The summary's footer says it is counts only, and it has no watermark.
- **No export files:** "export" is the print dialog only (including the browser's *Save as PDF*). The app still writes no files itself (rule P6).
- 6 new unit tests (summary counts, ordering, unknown values folded, months, nothing personal in the summary, no rows) and 4 new browser tests (`tests/e2e/print_buttons.spec.js`: warning, cancel, Escape and focus, an axe scan of the dialog, names and notes left out, the print layout showing only the report with its watermark, every matching row printed, the summary holding no names, candidate numbers, notes or teachers, and a left-over report never being printed).

### Possible later stages (not committed)
- Compare two snapshots of the log (e.g. term 1 vs term 2).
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

- Which dashboard views matter most? A proposed order is in Stage 4; review it after the first demo.
- What should print layouts contain? Stage 5b prints the same fields as the screen (names and notes optional). Review after the pilot.

## 8. Decisions log

| Date | Decision |
|---|---|
| 2026-12-10 | **Escalation removed** after trying pilot.5 on the real workbook: the share of concerns *Referred to Guidance* or *All supports exhausted* was 0% in every department, so it told the DHT nothing. Gone from the department cards, the ⚑ flags, the department and theme pages and the table view. Repeat concerns stay, under *Concerns*. **Main themes** now run across the bottom of each department card, larger: the four biggest themes with share and count. Release `1.0.0-pilot.6`. |
| 2026-12-10 | **The main user is the DHT, who wants a PT overview: which Principal Teachers (one per department) need support.** Pupil data stays, but is not the focus. (1) **Departments are found by sheet name**, not by header row: only Health & Wellbeing, Expressive Arts, Humanities, Languages, Technologies, Science and Maths are ticked, matched forgivingly (case, spaces, & / and, plurals, Mathematics/Math). The list is in one place, `src/ingest/departments.js`. Any other sheet (templates, copies) starts unticked even with the log's header row, and can still be ticked by hand. Replaces the Stage 1 header-row test for ticking. (2) **Header-row step**: the two big choices are *Confirm all suggested rows* and *Confirm one at a time*; column mapping is optional under *Advanced: check columns*; the data check moved to a **Data check** dashboard tab (same items, by sheet and row). A sheet that can't be confirmed says why in one line. (3) **Ready screen**: the 4 numbers, then a big *Open dashboard*; data quality folded away. (4) **Overview** = *Departments at a glance* (a card per department) and *Concern themes*, with four signals: follow-up backlog by wait band (`WAIT_BANDS`), volume against the other departments and the last 4 weeks against the 4 before (with an 8-week sparkline on a shared scale), escalation (*Referred to Guidance* or *All supports exhausted*) and repeat concerns, and theme mix. The workbook has no class sizes or staff numbers, so "against size" means against the other departments. A ⚑ with words marks what stands out; the rules are on screen (`src/dashboard/signals.js`). Cards are ordered most signals first (or by wait, concerns, sheet order). **Open or filter**: a department's or theme's *name* opens its page; a *Filter* button beside it filters the dashboard; chart bars and chips elsewhere still filter. **Department page** (headline numbers, backlog by band, trend, teachers, subjects, levels, themes, escalation, concern rows) and **theme page** (by department in numbers and as each department's share, backlog, trend, concern rows) work like the teacher page: Back and Escape, focus to the heading and back to the opener; pages stack (department → theme → Back). Pages follow the filters except their own department or theme. Release `1.0.0-pilot.5`. |
| 2026-12-08 | Pupil data is never committed. Synthetic data only in the repo and tests. |
| 2026-12-08 | Q1: Most users have no Python, so the dashboard is a **browser-only single HTML file**. Python is optional and for development only. |
| 2026-12-08 | Q2: Users are PTs, DHTs and Guidance, mostly on a whole-school view. Support a **department filter** and **department-only files**. |
| 2026-12-08 | Q3: Column names are identical on every sheet; only the header row position varies. Column mapping is only a fallback. |
| 2026-12-08 | Q4: Real files contain non-department sheets. **Auto-detect them and exclude by default.** |
| 2026-12-08 | Q5: Notes columns **are shown**, in the pupil profile and in whole-sheet tables. A "hide notes" toggle is available for projecting. |
| 2026-12-08 | Q6: Print/export is a likely need. Added as **Stage 5b**, with warnings. |
| 2026-12-08 | Q7: Settings profiles will be saved (no pupil data). |
| 2026-12-08 | Q8: Priorities undecided. Using the proposed build order in Stage 4. |
| 2026-12-08 | Q9: The supplied fake workbook may be committed as a test fixture (`tests/fixtures/attainment_log_FAKE.xlsx`). |
| 2026-12-08 | Spreadsheet reader: **read-excel-file** (maintained, no audit findings), not SheetJS. The npm copy of SheetJS is outdated, with known vulnerabilities, and its current version is only on SheetJS's own server, which this environment can't reach. **write-excel-file** (pinned 4.1.1, dev only) is used by the generator. |
| 2026-12-08 | Pupil profile made easier to read: each concern is a card with labelled department, subject, level and teacher, and teacher and PT columns; one colour per department; departments, subjects, teachers and themes shown as chips with counts; the timeline can be grouped by teacher, subject or department. Release `1.0.0-pilot.3`. |
| 2026-12-08 | The rest of the dashboard reads like the pupil profile. Users are mixed (PTs, DHTs and Guidance), so the whole-school view stays the default and one department is one click away. **One colour per department across every screen.** **Select anything to filter**: chart bars, department chips and the department list filter the whole dashboard, and select again to remove; active filters show as chips above the tabs, each with a × to remove it. Teacher action and PT action became filters too. **Filters**: dates, department, subject and teacher are always shown; the rest are under *More filters*. **Long lists are compact rows that open into the concern card** (notes in full), on Follow-up, *All concern rows* and the teacher page; the full table is still what prints. **Follow-up** is grouped by department, longest wait first, with bands for waiting under 2 weeks, 2 to 4 weeks, and 4 weeks or more. **Pupils** can be sorted by any column, with department chips. **Teacher page**: selecting a teacher shows every concern from them, pupil by pupil. Overview tiles open the list behind each number. Release `1.0.0-pilot.4`. |
| 2026-12-08 | First test run with the real workbook: (1) only rows with a **valid candidate number** are counted. Template rows prepared for teachers (#N/A name lookups, empty or pre-set drop-downs) are skipped; rows with entries but no candidate number are listed by sheet and row, not counted. Formula errors (#N/A etc.) count as empty. (2) Dates outside 2000–2099 (e.g. a year typed as 206) are flagged as unreadable, not charted. (3) The Attainment Concern column is typed in, so the **Overview** now shows *departments at a glance* and *concern themes* (keyword grouping; a concern can have several themes), the *Concern type* filter is a *Concern theme* filter, and charts split by type only when the column uses the fixed list. Weekly chart removed from the Overview. Release `1.0.0-pilot.2`. |
| 2026-12-08 | Stage 6: releases are versioned `1.0.0-pilot.N` during the pilot and `1.0.0` for roll-out. Each release has SHA-256 checksums; the build is reproducible. The user guide and DPO notes are Markdown in `docs/`, rendered to offline HTML at release time. GitHub releases are made by pushing a version tag. Legal decisions (lawful basis, DPIA) are left to the DPO. |
| 2026-12-08 | Stage 5b: printing is through **Print buttons with a warning first**, using the browser's print dialog; there are **no export files** (CSV or similar), so the app still writes nothing to disk. Printed profiles and tables can leave out names and notes, carry a watermark and a footer on every page, and the table prints every matching row in landscape. The summary is **counts only** and leaves out teacher names; unknown category values are folded into "Other value". |
| 2026-12-08 | Stage 5: accessibility is checked automatically with **axe-core** (dev only, not bundled) on every screen, plus hand-written keyboard tests. Printing uses the browser's own print with a print stylesheet; every printout carries a personal-data warning. A **Print** button with a warning first is left to Stage 5b. Performance work is caching only (no Web Worker): the 10 × 2,000-row target is met with room to spare. |
| 2026-12-08 | Stage 4: **no chart library**. Charts are plain HTML/CSS bars and columns: nothing extra to bundle or audit, and they print and scale cleanly. Concern-type colours are fixed slots checked with a colour-blind palette validator; values are printed on every bar and every chart has a table view. |
| 2026-12-08 | Stage 3: duplicate rows and name mismatches are **flagged, not fixed**. Every row is still counted, and the most common spelling of a name is shown. The session runs 1 Aug – 31 Jul and is worked out from the dates. |
| 2026-12-08 | Stage 2: profiles store column **letters**, not header text, so a profile can never carry a cell value. Dates typed as text are read in UK order (dd/mm/yyyy) only. A number stored with 7–8 digits is treated as a candidate number that lost its leading zero(s), and padded back to 9. |
| 2026-12-08 | Stage 1: hidden sheets are read from `xl/workbook.xml` with `fflate` (pinned 0.8.4), because read-excel-file does not report them. Department-sheet test: Candidate Number plus at least 9 of the 13 expected columns. |
