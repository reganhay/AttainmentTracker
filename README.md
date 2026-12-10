# Attainment Tracker Dashboard

An offline dashboard for the school's attainment-log workbook (`.xlsx`).
It lets PTs, DHTs and Guidance staff open the workbook, choose which
department sheets to include, confirm each sheet's header row, and explore
concerns linked by pupil across departments.

**Status:** Stage 6: release `1.0.0-pilot.5` is ready for a pilot (a PT overview for the DHT: which departments need support, with a page for each department and concern theme; simpler loading steps). See [PLAN.md](PLAN.md) for the full plan.

**Documents:** [user guide](docs/USER_GUIDE.md) · [data-protection notes for the DPO](docs/DATA_PROTECTION.md) · [pilot and roll-out plan](docs/PILOT.md)

## Data protection

> Pupil data is **never** stored in this repository or on shared drives.
> It is only ever opened on a council device, through the dashboard.

- The dashboard is **one HTML file**. It opens in Edge or Chrome and needs no installation.
- The workbook is read **into memory only**. Nothing is uploaded or saved, and closing the window clears it.
- The page has a Content-Security-Policy that **blocks all network access**.
  Automated tests confirm that the page makes no requests and stores nothing.
- The repository **refuses data files**. `.gitignore` blocks spreadsheets and CSVs.
  A pre-commit hook and CI reject any data file and any 9-digit (candidate) number.
- Only clearly fake fixtures are allowed: `tests/fixtures/*FAKE*.xlsx`.

## Using the dashboard

1. Get `AttainmentDashboard.html` from a release (or build it: see below).
2. Save it on the council device and double-click it to open it in your browser.
3. Open the attainment-log workbook from your local or council drive (choose it, or drag it onto the page).
4. Untick any sheets you don't need. Only sheets named after the seven departments (Health & Wellbeing, Expressive Arts,
   Humanities, Languages, Technologies, Science, Maths; close variants such as *Sciences* or *Mathematics* count) are ticked;
   every other sheet (instructions, lookup lists, templates, copies) is left out but can be ticked by hand. The list is in
   `src/ingest/departments.js`. Use **Only my department** for one sheet.
5. Continue, then **Confirm all suggested rows** or **Confirm one at a time** (see each sheet's first rows with the header
   row highlighted; click another row if it's wrong). Column mapping is optional, under *Advanced: check columns*.
   Names stay hidden unless you tick **Show names**.
6. Optionally **Save settings profile**. Next time, use **Load settings profile…** on the sheet screen
   to choose the same sheets and header rows in one step. The profile file holds sheet names,
   row numbers and column letters only: no pupil data.
7. The **Ready** screen shows four headline numbers and a big **Open dashboard** button. Only rows with a candidate number
   are counted; template rows prepared for teachers (names showing `#N/A`, empty drop-downs) are skipped. **Data quality**
   (the same candidate number with different names, duplicate rows, dates outside the session) is folded away until opened,
   listed by sheet and row number so you can fix it in the workbook.
8. **Open dashboard.** Use the filters at the top (dates, department, subject, level, teacher,
   concern theme, previous concern); every view follows them. The tabs are:
   - **Overview**: headline numbers, then the DHT's PT overview. **Departments at a glance** has a card per
     department with the signals that a PT may need support: follow-up backlog by wait (4+ weeks, 2–4 weeks,
     under 2 weeks), volume compared with the other departments and over the last 4 weeks, escalation (referred to
     Guidance, all supports exhausted, repeat concerns) and theme mix, with a ⚑ on anything that stands out.
     **Concern themes** groups the typed Attainment Concern text by keywords. Select a department's or theme's
     **name** to open its own page (backlog, trend, teachers, subjects, levels, themes, escalation, concern rows);
     its **Filter** button narrows the whole dashboard to it instead.
   - **Pupils**: search by name or candidate number; show only pupils in several departments
     or with repeat concerns. Select a pupil to open their **profile**: every concern across
     all departments as a timeline, with both notes columns.
   - **Follow-up**: concerns still waiting for a PT action, oldest first.
   - **Departments & subjects**: breakdowns by subject, level, teacher and action, and a table
     of every concern row that you can search and sort.
   - **Data check**: what was read from each sheet and anything to fix in the workbook (missing candidate
     numbers, bad dates, name clashes, template rows skipped), by sheet and row number.
9. Before sharing your screen or projecting, tick **Mask names** (initials only) and
   **Hide notes**.
10. To print, use one of the **Print** buttons. Each shows a warning first and nothing prints
    until you choose **Print**:
    - **Print profile…** (in a pupil profile): every concern for the pupil, for a Guidance meeting.
    - **Print these rows…** (above the table on *Departments & subjects*): **every** row that matches
      the filters and search, not just the 50 on screen. It prints landscape.
    - **Print summary (counts only)…** (top of the dashboard): headline numbers and counts by department,
      subject, level, month and action, with **no** names, candidate numbers, notes or teacher names.

    For a profile or the table you can leave out names (initials instead) and notes. Those printouts
    carry a **PERSONAL DATA** watermark, a personal-data warning at the top, and a footer with the
    date printed and page numbers. Keep them secure and shred them when no longer needed. If you
    choose *Save as PDF*, save it only somewhere approved for pupil data. The dashboard itself never
    saves a file. The browser's own print (Ctrl+P) still prints the current screen, with the same
    warning, watermark and footer.

### Keyboard and screen readers

- Press **Tab** on any screen to reach **Skip to main content**.
- When a new screen opens, focus moves to its heading.
- On the dashboard tabs, use the **arrow keys**, **Home** and **End**.
- In a pupil profile, teacher page, department page or theme page, **Escape** or **Back** returns you to where you opened it.
- Every chart has a **Show as a table** view, and changes such as the number of concerns shown
  are read out by screen readers.

### If the workbook won't open

| Message | What to do |
|---|---|
| Password-protected | Remove the password in Excel (File, Info, Protect Workbook), save it on your council device, and open it again. |
| Temporary file Excel makes (`~$…`) | You chose Excel's lock file. Choose the workbook itself. |
| Open in Excel, moved or renamed | Close the workbook in Excel (or choose it again if it moved), then try again. |
| Old-style `.xls` or CSV | Open it in Excel and **Save As** an Excel Workbook (`.xlsx`). |
| Not a readable Excel workbook | Open it in Excel and save it again. |

## Development

Needs Node.js 22+ (developer machines only, not end users).

```bash
npm install            # also enables the privacy pre-commit hook
npm run dev            # live-reload dev server (no CSP in dev mode)
npm run build          # -> dist/AttainmentDashboard.html (single file)
npm test               # unit tests
npm run test:e2e       # build + browser tests (offline, accessibility, printing, Print buttons, 10 × 2,000-row performance)
npm run privacy:check  # scan every tracked file for data
npm run release        # tests, then build the release into release/ (see below)
```

### Making a release

1. Set the version: `npm version 1.0.0-pilot.5 --no-git-tag-version`, and commit.
2. `npm run release`. This runs every test, then builds `release/attainment-dashboard-v<version>/`
   (dashboard, user guide, data-protection notes, licences, release notes, `SHA256SUMS.txt`) and a zip.
   It refuses to build from uncommitted changes, and lists any contacts still to fill in under `docs/`.
3. To publish it on GitHub, push a matching tag: `git tag v1.0.0-pilot.5 && git push origin v1.0.0-pilot.5`.
   The release workflow tests, builds and attaches the files.

The build is reproducible: the same commit always gives a dashboard with the same SHA-256.

### Fake data

```bash
npm run fake -- --out data/attainment_log_FAKE.xlsx --seed 7 --departments 4 --rows 150
```

This creates a workbook with the real column layout and made-up pupils. It includes:

- a different header row on each sheet
- department sheets named after the school's departments (some as variants: *Sciences*, *Mathematics*)
- extra non-department sheets (Instructions, Lookups, Class List, and a blank Template that has the
  full header row but must not be ticked)
- edge cases: a leading-zero candidate number, a candidate number stored as a number,
  blank rows, stray spaces, a name mismatch, a date typed as text, and a duplicate row
- a hidden sheet (Lookups), as real logs often have

The `data/` folder is git-ignored. The command prints an "answer key" (sheets, header rows, counts) for checking.

### Layout

```
src/            dashboard source (bundled into one HTML file)
docs/           user guide, DPO notes, pilot plan (rendered into each release)
tools/          fake-data generator, privacy check, release script
tests/unit/     Vitest unit tests
tests/e2e/      Playwright browser tests against the built file
tests/fixtures/ fake workbooks only (name must contain FAKE)
.githooks/      pre-commit privacy hook
```
