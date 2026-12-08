# Attainment Tracker Dashboard: data-protection notes for the DPO

**Version covered:** {{VERSION}} · **Prepared:** {{DATE}}

These notes describe what the Attainment Tracker Dashboard does and doesn't do with personal data.
They are written to support the school's Data Protection Officer in deciding whether a Data
Protection Impact Assessment (DPIA) is needed and, if it is, in completing one. They describe the
tool's design and the checks that back it up. They do **not** make the legal decisions (lawful
basis, whether a DPIA is required, retention): those are for the DPO and the council as data controller.

## 1. Summary

- The dashboard is **one HTML file** that staff open in Edge or Chrome on a council device. It needs no
  installation, no server, no account and no internet connection.
- It reads the school's existing **attainment-log workbook** (`.xlsx`) that the member of staff already
  has access to. The workbook is read **into the browser's memory only** and is **not changed**.
- It **sends nothing anywhere**. A Content-Security-Policy built into the file blocks all network
  access, and automated tests confirm that no request is made.
- It **stores nothing**. No browser storage, cookies, cache files or logs. Closing the window, or
  choosing *Close this file*, discards the data.
- The only things that can leave the screen are a **settings file** (which sheets and rows to use; it is
  checked to contain no pupil data) and **printouts** made deliberately by the user after a warning.
- It is a **new way of viewing data the school already holds and staff already access**. It creates
  no new dataset, no copy and no new recipient of the data.

## 2. What the tool is for

Principal Teachers, Depute Head Teachers and Guidance staff use the attainment log to record and follow
up concerns about a pupil's attainment (poor attendance, behaviour or test results) in each department.
The log has one sheet per department. The dashboard combines the sheets **on screen** so staff can:

- see concerns for their own department, or across departments;
- see pupils with concerns in several departments (for Guidance and DHTs);
- see which concerns are still waiting for a PT response;
- view one pupil's concerns across all departments, for example before a Guidance meeting.

## 3. Personal data involved

The dashboard reads whatever is in the workbook the user opens. In the school's log, that is:

| Data | Whose | Notes |
|---|---|---|
| Candidate number (9 digits) | Pupil | Used to link a pupil's rows across sheets. |
| Known-as name and surname | Pupil | Can be masked on screen and left out of printouts. |
| Subject, level | Pupil | |
| Concern type, date, previous concern (Yes/No) | Pupil | Attendance, behaviour, test results. |
| Teacher action, PT action | Pupil | E.g. "Home Contacted", "Referred to Guidance". |
| Additional teacher notes, additional PT notes | Pupil | **Free text.** May contain sensitive detail. Could, if staff write it, include special-category data (for example health). Can be hidden on screen and left out of printouts. |
| Subject teacher name | Staff | |

The tool adds no new data. It works out counts (for example, number of concerns per department) and
flags possible data-quality problems (a candidate number with two different names, duplicate rows,
dates outside the session). These exist only on screen.

**Data subjects:** pupils (secondary school age, so children) and teaching staff.

## 4. How data flows

```
Attainment-log workbook (already on a council drive or device; unchanged)
        │  user chooses the file in the dashboard
        ▼
Browser memory on the council device (only while the window is open)
        │
        ├──► Screen (filters, charts, tables, pupil profile)
        ├──► Printer or "Save as PDF" (only when the user chooses Print, after a warning)
        └──► Settings file (sheet names, row numbers, column letters only; no pupil data)

Nothing goes to the internet, a server, the council network, or browser storage.
```

## 5. What the tool does not do

| The tool does not… | How this is enforced or checked |
|---|---|
| connect to the internet or any server | A Content-Security-Policy in the file blocks network requests (`connect-src 'none'`, `default-src 'none'`). All code is inside the one file; nothing is loaded from elsewhere. Automated browser tests check that opening the page and using every screen makes **no network request**, and that attempts to send data (fetch, XHR, image beacons) are **blocked**. |
| store data in the browser | No localStorage, sessionStorage, IndexedDB or cookies are used. Tests check that storage is still empty after a workbook has been opened and the dashboard used. |
| save a copy of the data | The tool never writes a file containing pupil data. Its only file output is the settings file below. Printing goes through the browser's own print dialog, chosen by the user. |
| change the workbook | The browser gives the page read-only access to the chosen file. |
| keep data after it is closed | Data is held in the page's memory only. *Close this file* clears it; closing the window or tab discards it. Reopening the page starts empty. |
| send usage data, analytics or error reports | There is no telemetry of any kind, and the network block would stop it anyway. |
| decide anything about a pupil | It only counts, filters and displays what staff have recorded. It makes no automated decisions and does no profiling beyond showing a pupil's own recorded concerns together. |

## 6. Safeguards built in

**On screen**
- A notice on every screen: *"Pupil data stays on this device… nothing is uploaded or saved, and
  everything is cleared when you close this window."*
- While checking header rows, pupil names in the preview are **masked** unless the user ticks *Show names*.
- **Mask names** (initials only) and **Hide notes** switches for screen sharing or projecting. When names
  are masked, search no longer matches names; when notes are hidden, search no longer matches notes, so
  a search can't reveal them.
- The data-quality report lists **sheet names, row numbers and counts only**, never names or numbers.

**Settings file**
- To save time next session, the user can save a small settings file
  (`attainment-dashboard-settings.json`). It holds only sheet names, which sheets are included, header
  row numbers and column **letters**: not even the column headings.
- It is checked before saving and when loading. Anything else (an unexpected field, a value that isn't a
  column letter, any 9-digit number) is rejected.

**Printing**
- Printing is **never automatic**. Each Print button first shows a warning that says what the printout
  contains, how many rows, to keep it secure and shred it, and that a *Save as PDF* copy should only be
  saved somewhere approved for pupil data. Nothing prints unless the user chooses **Print**.
- For a pupil profile or table, the user can leave out **names** (initials instead) and **notes**.
- Printouts with personal data carry a boxed warning at the top, a **PERSONAL DATA** watermark on every
  page, and a footer on every page with the date and time printed and page numbers.
- A **counts-only summary** is available for reports. It has no names, candidate numbers, notes or
  teacher names. Its warning points out that very small numbers can still identify a pupil.
- The printed report exists in the page only while printing, and is cleared straight after.

**Accessibility:** every screen is checked against WCAG 2.1 AA with automated tests and keyboard tests,
so the tool can be used by staff who rely on a keyboard or screen reader.

## 7. Risks that remain, and suggested controls

The tool cannot control what happens outside the browser window. These risks are for the school to manage,
mostly with existing policies.

| Risk | Suggested control |
|---|---|
| **Printouts or PDFs** are left on a printer, lost, or saved somewhere unsuitable. | Existing printing and records policy; secure (follow-me) printing where available; staff reminded by the on-screen warning; shred after use. Use the counts-only summary where names aren't needed. |
| **Screen seen by others** (shared screens, projectors, open offices). | *Mask names* and *Hide notes* switches; lock the screen when away (Windows + L); close the file when finished. |
| **The window is left open** with data on screen. The tool has no automatic time-out. | Device screen-lock policy; staff guidance to close the window or use *Close this file*. |
| **Browser extensions** with permission to read web pages could read what is on screen. | Use a managed council browser with only approved extensions. |
| **Using the tool on a personal or non-council device.** | Staff guidance: council devices only. The tool itself can't tell which device it is on. |
| **A changed copy of the dashboard** (accidentally or deliberately altered) could behave differently. | Distribute the file from one controlled location. Each release has a **SHA-256 checksum**; check it before use (see the user guide). The build is reproducible: building the same version from the source gives a file with the same checksum. |
| **Memory and system files.** While open, the data is in the device's memory, which the operating system can write to its page file. | Council device encryption (e.g. BitLocker) and standard device management. |
| **Accuracy.** The dashboard is only as accurate as the workbook. | Data-quality flags (name mismatches, duplicates, odd dates) with sheet and row numbers so staff can correct the workbook. |
| **Free-text notes** could contain more sensitive information than the log is meant to hold. | Guidance for staff on what to record in the log; notes can be hidden on screen and left out of printouts. |

## 8. Points for a DPIA

| DPIA question | Information |
|---|---|
| Is this a new processing activity? | The tool is a new **means** of viewing an existing record (the attainment log), used by the same staff for the same purpose. It creates no new dataset, recipient or storage location. |
| Controller | The council, as education authority (for the DPO to confirm). |
| Processors / third parties | None. No supplier hosts or receives any data. The bundled code libraries run inside the browser and send nothing. |
| Lawful basis | For the DPO to confirm. The purpose is the same as that of the existing attainment log (monitoring and supporting pupils' progress). |
| Special-category data | Not designed to hold it, but free-text notes might. See section 7. |
| Children's data | Yes: secondary-school pupils. |
| Data minimisation | Users include only the department sheets they need; names can be masked and notes hidden; the summary prints counts only. |
| Storage and retention | The tool keeps nothing. Retention is governed by the existing workbook and any printouts. |
| Security | Runs offline on the council device; network access blocked; no storage; checksummed releases; see sections 5–7. |
| International transfers | None. |
| Subject access requests | The tool holds no data of its own. The attainment-log workbook remains the record to search. |
| Automated decision-making | None. |

## 9. Technical details

- **File:** `AttainmentDashboard.html`, version {{VERSION}}, SHA-256 `{{SHA256}}`.
- **Browsers:** current Microsoft Edge or Google Chrome. The print footer needs version 131 or later.
- **Content-Security-Policy:** `{{CSP}}`
  (`script-src`/`style-src 'unsafe-inline'` allow only the code inside the file itself; `worker-src blob:` lets
  the spreadsheet reader unzip the workbook in a background thread created in memory.)
- **Third-party code inside the file** (all MIT licence; full texts in `THIRD-PARTY-LICENCES.txt`):
  {{BUNDLED}}.
  `npm audit` reported **{{AUDIT}}** for the runtime dependencies when this release was built.
- **Source and tests:** the source code, development plan and test suite are kept in the project's
  repository. The repository itself is protected from holding pupil data: data files and 9-digit numbers
  are rejected on every commit and in CI, and only synthetic test data is used.
- **Evidence:** automated tests run on every change and before each release, including:
  - no network requests, no storage, and blocked network attempts (`tests/e2e/offline.spec.js`);
  - no storage or requests after a full journey through the dashboard (`tests/e2e/dashboard.spec.js`);
  - settings files holding no cell values (`tests/unit/headers.test.js`, `tests/e2e/headers.spec.js`);
  - print warnings, names and notes left out on request, reports cleared after printing, and the summary
    holding no personal data (`tests/e2e/print_buttons.spec.js`, `tests/unit/print.test.js`);
  - WCAG 2.1 AA checks on every screen (`tests/e2e/accessibility.spec.js`).

## 10. Contacts

- **Tool owner:** Regan Hay, PT Equity, Preston Lodge High School
- **DPO:** _[name]_
- **Report a problem or a data-protection concern about the tool:** Regan Hay (PT Equity)
