# Attainment Tracker Dashboard: user guide

**Version {{VERSION}}** · For Principal Teachers, Depute Head Teachers and Guidance staff

The dashboard opens the school's attainment-log workbook and shows the concerns from each department
together, linked by pupil. It runs **entirely on your council device**: nothing is uploaded or saved,
and everything is cleared when you close the window.

## Before you start

- Use a **council device** with **Microsoft Edge or Google Chrome**, kept up to date.
- Use the copy of `AttainmentDashboard.html` from _[the school's agreed location]_. Don't use a copy sent by
  email or found elsewhere.
- **Check your copy is genuine** the first time you use a new version (it takes a minute):
  1. Open PowerShell (Start menu, type *PowerShell*).
  2. Type `Get-FileHash ` (with a space), drag `AttainmentDashboard.html` into the window, and press Enter.
  3. The *Hash* shown must match this release's code (also in `SHA256SUMS.txt`). PowerShell shows it in
     capitals; that doesn't matter.

     `{{SHA256}}`

     If it doesn't match, don't use the file. Tell Regan Hay (PT Equity).

## Opening the workbook

1. Double-click `AttainmentDashboard.html`. It opens in your browser.
2. Choose the attainment-log workbook (`.xlsx`), or drag it onto the page.
3. **Choose sheets.** Department sheets are ticked for you; instructions and lookup lists are left out.
   Untick any department you don't need, or use **Only my department**.
4. **Check header rows.** For each sheet, the row with the column headings is highlighted. If it's wrong,
   click the right row. Read the **data check** for problems such as missing candidate numbers or dates.
   Names are hidden here unless you tick *Show names*. Choose **Confirm** (or **Confirm all suggested rows**).
5. *Optional:* **Save settings profile**. Next time, use **Load settings profile…** on the sheet screen to
   do steps 3–4 in one go. The settings file holds sheet names, row numbers and column letters only: no pupil data.
6. The **Ready** screen shows how many pupils and concerns were found. Only rows with a **candidate number** are
   counted: rows prepared in advance for teachers (names showing `#N/A`, empty drop-downs) are skipped. A row with
   something entered but no candidate number isn't counted either; it's listed so you can add the number. You'll also
   see any **data-quality** problems
   (for example, one candidate number with two different names), with sheet and row numbers so you can fix
   them in the workbook. Choose **Open dashboard**.

## Using the dashboard

**Filters** at the top apply to every tab. Dates, department, subject and teacher are always shown. Choose
**More filters** for a custom date range, level, concern theme, previous concern, teacher action and PT action.
Each filter in use is shown as a chip under the filters: select its **×** to remove it, or use *Clear filters*.

**Select anything to filter.** A bar in a chart, a department (in *Departments at a glance*, a pupil's row or a
concern row) filters the whole dashboard to it. Select it again to remove the filter. Each department has the
same colour on every screen. Select a **teacher's name** anywhere to open their page.

| Tab | What it shows |
|---|---|
| **Overview** | Total concerns, pupils, pupils in more than one department, concerns awaiting PT action: select a number to see the list behind it. **Departments at a glance**: concerns, pupils, concerns awaiting PT action and the longest wait for each department (select a number awaiting PT action to see those concerns in Follow-up). **Concern themes**: the Attainment Concern column grouped by its wording into attendance, behaviour, results & assessments, effort & engagement, coping with the course, other and not given. A concern can mention more than one theme. |
| **Pupils** | Every pupil with concerns, most first. Select a column heading to sort, for example by awaiting PT or latest concern. Search by name or candidate number. Show only pupils in several departments, with repeat concerns, or awaiting PT action. Select a pupil to open their **profile**. |
| **Follow-up** | Concerns with no PT action yet, grouped by department, the longest wait first. The coloured boxes count concerns waiting **4 weeks or more**, **2 to 4 weeks** and **under 2 weeks**; select one to show only those. *Group by: None* gives one list, oldest first. |
| **Departments & subjects** | Breakdowns by subject, level, teacher and action, and every concern that matches your filters, searchable and sortable. |

Lists of concerns show **one line per concern**, with the start of the teacher's note. **Select a row** (or its ▸)
to open the full concern: department, subject, level, teacher, and the teacher's and PT's actions and notes in
full. *Open all details* opens every row on screen.

A **teacher page** shows every concern from one teacher, pupil by pupil, with their departments, subjects and
levels. **Filter the dashboard to this teacher** applies a teacher filter to every tab.

A **pupil profile** shows every concern for that pupil across all departments as a timeline. Each concern is a
card showing its department, subject, level and teacher, with the teacher's and PT's actions and notes side by side.
Use **Group by** to see the concerns from each teacher, subject or department together. Concerns outside your
current filters are still shown, slightly faded. **Back** (or Escape) returns you to where you were.

Every chart has **Show as a table**.

## Sharing your screen or projecting

Before sharing or projecting, tick **Mask names** (initials only) and **Hide notes** at the top of the dashboard.

## Printing

Use the **Print** buttons. Each shows a warning first, and nothing prints until you choose **Print**.

| Button | Where | Prints |
|---|---|---|
| **Print profile…** | In a pupil profile | Every concern for the pupil, for example for a Guidance meeting. |
| **Print these rows…** | Above the table on *Departments & subjects* | **Every** row matching your filters and search (not just those on screen), in landscape. |
| **Print summary (counts only)…** | Top of the dashboard | Counts by department, subject, level, month and action. **No** names, candidate numbers, notes or teacher names. |

For a profile or the table you can leave out names (initials instead) and notes. These printouts are marked
**PERSONAL DATA** on every page.

- Print only what you need. Use the counts-only summary for reports where names aren't needed.
- Collect printouts straight away, keep them secure, and **shred** them when finished.
- If you choose **Save as PDF**, save it only somewhere approved for pupil data, and delete it when finished.

## When you've finished

Choose **Close this file**, or close the browser window. Either clears everything. Nothing needs to be deleted.

## Keyboard and screen readers

- Press **Tab** to reach **Skip to main content**. Focus moves to each new screen's heading.
- On the dashboard tabs, use the **arrow keys**, **Home** and **End**.
- Changes such as the number of concerns shown are read out by screen readers.

## If something goes wrong

| Message or problem | What to do |
|---|---|
| Password-protected | Remove the password in Excel (File › Info › Protect Workbook), save it on your council device, and open it again. |
| Temporary file Excel makes (`~$…`) | You chose Excel's lock file. Choose the workbook itself. |
| Open in Excel, moved or renamed | Close the workbook in Excel (or find it again if it moved), then try again. |
| Old-style `.xls` or CSV | Open it in Excel and **Save As** an Excel Workbook (`.xlsx`). |
| A sheet's header row isn't found | Click the row with the column headings in the preview, and set any missing columns in the drop-downs. |
| No footer or page numbers on printouts | Update Edge or Chrome (version 131 or later). |
| "Something went wrong" | Reload the page and open the workbook again. Nothing has been saved or sent. If it keeps happening, tell Regan Hay (PT Equity) what you were doing (don't send the workbook or screenshots of pupil data). |

**Help and feedback:** Regan Hay (PT Equity)
