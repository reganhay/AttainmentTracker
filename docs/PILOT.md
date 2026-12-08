# Attainment Tracker Dashboard: pilot and roll-out plan

This plan covers Stage 6 of [PLAN.md](../PLAN.md): pilot with one department, gather feedback, then roll out
school-wide. Fill in the bracketed parts.

## 1. Before the pilot

| ✓ | Step | Who |
|---|---|---|
| ☐ | Share `Data-Protection-Notes.html` from the release with the DPO. Agree whether a DPIA is needed and record the decision. | Tool owner, DPO |
| ☐ | Agree where the released file is kept (one location staff can read but not change), e.g. _[location]_. | Tool owner, IT |
| ☐ | Put the release files there. Check the dashboard's SHA-256 against `SHA256SUMS.txt`. | Tool owner |
| ☐ | Check the pilot devices have Edge or Chrome version 131 or later (`edge://version` or `chrome://version`). | IT |
| ☐ | Fill in the contacts in the user guide and data-protection notes (search for `[`), rebuild the release, and recheck the checksum. | Tool owner |
| ☐ | Choose the pilot department and 2–4 pilot users (ideally a PT, a class teacher and a Guidance teacher). | DHT |
| ☐ | Brief pilot users (15 minutes): the user guide, *Mask names* / *Hide notes*, printing safely, and **not** sending screenshots of pupil data with feedback. | Tool owner |

## 2. The pilot

- **Department:** _[e.g. Technologies]_ · **Dates:** _[start]_ to _[end]_ (suggested: 3–4 weeks, including at least
  one round of follow-up meetings).
- Pilot users use the dashboard alongside their usual way of working, with their own department's sheet and,
  for Guidance, the whole workbook.
- Keep using the workbook as the record: the dashboard only reads it.
- Report problems straight away to Regan Hay (PT Equity). Describe what happened in words; **never send the workbook,
  screenshots or printouts with pupil data**. Fake-data screenshots are fine.

### Things to try

1. Open the workbook and get to the dashboard. Note how long it takes the first time and with a settings profile.
2. Filter to your department; find the concerns awaiting PT action.
3. Find a pupil with concerns in several departments and open their profile.
4. Print a pupil profile (try leaving out names or notes) and a counts-only summary.
5. Use *Mask names* and *Hide notes* as you would before sharing your screen.
6. Look at the data-quality list on the Ready screen: were the problems real?

## 3. Feedback form

Ask each pilot user at the end. No pupil names or numbers in answers.

1. Your role: PT / class teacher / Guidance / DHT / other.
2. How often did you use the dashboard? (never / once / weekly / several times a week)
3. Did the workbook open without help? If not, what went wrong?
4. Was the header-row step clear? (1 = confusing … 5 = clear)
5. Which tab was most useful? Which least?
6. Did the dashboard save you time compared with the workbook alone? (much less / less / same / more / much more)
7. Did any numbers look wrong compared with the workbook? Describe without pupil details.
8. Were the data-quality flags useful, or noisy?
9. Did you print anything? Was the warning clear? Was the printout what you needed?
10. On a printed pupil profile, is anything missing, or anything you'd rather leave off?
11. Did you use *Mask names* / *Hide notes*? Anything else needed for screen sharing?
12. Any accessibility problems (keyboard, screen reader, colours, text size)?
13. What one change would make it most useful?
14. Should it be rolled out to other departments? (yes / yes with changes / no)

## 4. Decide

Hold a short review with the pilot users, the DHT and the DPO.

**Suggested criteria for roll-out**
- No data-protection incidents and no unresolved DPO concerns.
- Counts in the dashboard match the workbook wherever users checked.
- Most pilot users say *yes* or *yes with changes* to question 14.
- No problem that stops a user opening their workbook.

Record the outcome in the decisions log in [PLAN.md](../PLAN.md). Changes found in the pilot go into a new
release (for example `1.0.0-pilot.2`), which is checked again before roll-out. Answer the open question in
PLAN.md about what printed profiles should contain.

## 5. Roll-out

| ✓ | Step |
|---|---|
| ☐ | Make the roll-out release (version `1.0.0`): `npm version 1.0.0 --no-git-tag-version`, then `npm run release`. |
| ☐ | Replace the pilot file in the agreed location; remove old versions so only one copy is in use. Publish the checksum. |
| ☐ | Send all PTs, DHTs and Guidance staff the user guide, with a reminder of the printing and screen-sharing advice. |
| ☐ | Offer a short demonstration at a PT meeting (use fake data: `npm run fake`). |
| ☐ | Review after one term: feedback, any incidents, and whether the DPIA (if any) needs updating. |

## 6. Updates later

For every new version: run the full test suite, build with `npm run release`, update the release notes, give the
DPO the new data-protection notes if anything about data handling changed, and replace the file in the agreed
location with its new checksum.
