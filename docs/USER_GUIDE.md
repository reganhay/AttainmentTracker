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
3. **Choose sheets.** Only the seven department sheets are ticked for you: **Health & Wellbeing, Expressive Arts,
   Humanities, Languages, Technologies, Science and Maths** (small differences such as *Sciences*, *Mathematics* or
   *Health and Wellbeing* are recognised). Every other sheet, such as instructions, lookup lists, templates or copies, is
   left unticked; tick one if you want it included. Untick any department you don't need, or use **Only my department**.
4. **Confirm header rows.** The header row is the row with the column headings (Candidate Number, Known As, Surname, …).
   The dashboard finds it on each sheet. Choose one of the two big buttons:
   - **Confirm all suggested rows**: the quickest way, and the suggestions are usually right.
   - **Confirm one at a time**: see the first rows of each sheet with the header row highlighted. If it's wrong, click
     the right row, then **Confirm**. Names are hidden in this preview unless you tick *Show names*.

   You don't normally need to change anything else. *Advanced: check columns* (under the preview) lets you match a
   column by hand if a heading has been changed in the workbook. Then choose **Continue**.
5. *Optional:* **Save settings profile**. Next time, use **Load settings profile…** on the sheet screen to
   do steps 3–4 in one go. The settings file holds sheet names, row numbers and column letters only: no pupil data.
6. The **Ready** screen shows four numbers: pupils, pupils with concerns in more than one department, pupils in three or
   more departments, and concerns awaiting PT action. Choose **Open dashboard**. Only rows with a **candidate number**
   are counted: rows prepared in advance for teachers (names showing `#N/A`, empty drop-downs) are skipped.
   **Data quality** is folded away under the button: open it to read anything to fix in the workbook (for example,
   one candidate number with two different names), with sheet and row numbers. The same list is on the dashboard's
   **Data check** tab.

## Using the dashboard

**Filters** at the top apply to every tab. Dates, department, subject and teacher are always shown. Choose
**More filters** for a custom date range, level, concern theme, previous concern, teacher action and PT action.
Each filter in use is shown as a chip under the filters: select its **×** to remove it, or use *Clear filters*.

**Open or filter.** On the Overview, select a **department's or theme's name** to open its own page. The **Filter**
button beside it narrows the whole dashboard to it instead (select it again to remove the filter). Elsewhere, a bar in
a chart or a department chip (in a pupil's row or a concern row) filters the whole dashboard. Each department has the
same colour on every screen. Select a **teacher's name** anywhere to open their page.

| Tab | What it shows |
|---|---|
| **Overview** | Total concerns, pupils, pupils in more than one department, concerns awaiting PT action: select a number to see the list behind it. **Departments at a glance**: a card for each department showing the signals that a PT may need support (see below). **Concern themes**: the Attendance, Behaviour, Results & assessments, Effort & engagement, Coping with the course, Other and Not given themes, each with its number of concerns, its share, the change over the last 4 weeks, and the departments it is most in. A concern can mention more than one theme. |
| **Pupils** | Every pupil with concerns, most first. Select a column heading to sort, for example by awaiting PT or latest concern. Search by name or candidate number. Show only pupils in several departments, with repeat concerns, or awaiting PT action. Select a pupil to open their **profile**. |
| **Follow-up** | Concerns with no PT action yet, grouped by department, the longest wait first. The coloured boxes count concerns waiting **4 weeks or more**, **2 to 4 weeks** and **under 2 weeks**; select one to show only those. *Group by: None* gives one list, oldest first. |
| **Departments & subjects** | Breakdowns by subject, level, teacher and action, and every concern that matches your filters, searchable and sortable. |
| **Data check** | What was read from each sheet and anything to fix in the workbook: missing candidate numbers, unreadable dates, one candidate number with different names, duplicate rows, template rows skipped. Each is given by sheet and row number. The filters don't change it. |

### Which departments need support?

Each card in **Departments at a glance** shows:

- **Awaiting PT action**: concerns with no PT action yet, split into waiting **4 weeks or more**, **2 to 4 weeks** and
  **under 2 weeks**, and the longest wait. Select the number to see those concerns in Follow-up.
- **Concerns**: how many, how many pupils, and where the department comes compared with the others. The small columns
  show the last 8 weeks, a week each, on the same scale for every department; the text gives the last 4 weeks against
  the 4 weeks before. (The workbook has no class sizes or staff numbers, so departments are compared with each other.)
- **Escalated**: the share of concerns *Referred to Guidance* (teacher action) or marked *All supports exhausted*
  (PT action), against the whole school, and the number of **repeat concerns** (marked *Previous Concern*, or another
  concern about the same pupil in the same subject).
- **Main themes**: which concern themes make up most of the department's concerns.

A **⚑** marks anything that stands out: concerns waiting 4 weeks or more; many more concerns than most departments;
concerns rising sharply; or far more escalation than the whole school. *How the ⚑ signals are worked out* (under the
cards) gives the exact rules. Cards with the most signals come first; use **Order** to sort by longest wait, most
concerns or sheet order. Everything follows the filters at the top, so you can look at, say, the last 30 days.

A **department page** (select the department's name) shows its headline numbers, the follow-up backlog by wait (select
a box to see those concerns in Follow-up), concerns per week, its teachers, subjects, levels and themes, escalation,
then every concern as a list you can open. Select a teacher to open their page, or a theme to open the theme's page.
A **theme page** shows the theme across departments (in numbers, and as a share of each department's own concerns),
its backlog, concerns per week and every concern. Pages follow your filters, apart from a filter for that department
or theme. **Back** (or Escape) returns you to where you were.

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
| A sheet's header row isn't found | Choose **Confirm one at a time**, click the row with the column headings in the preview, and if needed set any missing columns under *Advanced: check columns*. |
| A department isn't ticked | Its sheet name isn't one of the seven departments (perhaps it has been renamed). Tick it by hand. |
| No footer or page numbers on printouts | Update Edge or Chrome (version 131 or later). |
| "Something went wrong" | Reload the page and open the workbook again. Nothing has been saved or sent. If it keeps happening, tell Regan Hay (PT Equity) what you were doing (don't send the workbook or screenshots of pupil data). |

**Help and feedback:** Regan Hay (PT Equity)
