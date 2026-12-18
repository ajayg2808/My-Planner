# My Planner User Guide

Plan your time off, understand your balance, and keep your data in your control.

## Getting started

On first use, enter a display name, choose a holiday region and plan-year start, and select your working days. Choose **Start planning** to save the setup. You can change these choices later in Settings.

![First-run setup with a holiday region and working week](./setup.png)

1. Choose a **public holiday region** and **working week** in Settings. Add company holidays or optional festivals under Holidays.
2. Open **Balances** and select **Manage categories** to review your leave types, entitlements, carry-over, and suggestion rules.
3. Select dates on the year calendar or choose **New entry**. Choose a leave type and status, then save the entry.
4. Open **Opportunities** to explore suggested time off, or **Insights** to review your year.

On wide screens, the side panel scrolls independently. Once it reaches the top or bottom, continuing to scroll in that direction scrolls the page.

## Calendar and entries

Use **Year** for the calendar or **List** to find and edit entries. Select a day or drag across a range to open the entry editor. Double-click an existing entry to edit it.

![Calendar showing a multi-week tentative leave with weekends retaining their non-working-day color](./calendar.png)

*A leave spanning multiple weeks leaves non-working days in their week-off color.*

- **Leave category:** A type of entry, such as General Leave or Earned Leave. Its color appears on the calendar.
- **Confirmed:** A booking you have committed to. Confirmed working days count against a tracked balance.
- **Tentative:** A provisional booking. Settings determines whether it counts against your remaining balance.
- **Half day:** Use the first-day or last-day option to book half a working day. Non-working days and holidays do not consume ordinary leave balance.

Entries can include a destination and note. The editor warns about overlaps and insufficient balances; overlapping entries of the same type are not allowed.

![New entry editor with category, status, dates, and half-day options](./entry.png)

*The entry editor lets you choose dates, status, and optional details.*

Choose **List** to review entries for the plan year. Use **Filter by type** to narrow the list, and use **Edit** or **Delete** on a row to change or remove an entry.

![Entry list with a category filter, confirmed and tentative entries, and edit and delete controls](./list.png)

When editing a non-festival entry, use **Move** to shift it by one day or one week. For a multi-day entry, choose the date the second part starts and select **Split** to create two entries.

![Edit entry dialog scrolled to the Move and Split controls](./entry-actions.png)

## Categories and balances

In **Balances**, select **Manage categories** to add, rename, recolor, or delete a category and set its allowance for the displayed plan year.

![Balances panel showing remaining days, tracked categories, and the Manage categories button](./balances.png)

![Manage categories dialog showing allowances and bridge-day rules](./categories.png)

- **Entitlement:** The number of days available for that category in the plan year.
- **Carry-over:** Additional days brought into that year. Future plan years automatically carry forward the previous year's remaining balance, or zero if it is overdrawn. Total available is entitlement plus carry-over.
- **Taken, planned, tentative:** Taken is confirmed leave before today; planned is confirmed leave from today onward. Tentative leave is shown separately.
- **Remaining:** Total available minus taken and planned days, and tentative days if that setting is enabled.
- **Tracks balance:** Controls whether the category has an allowance. A category without balance tracking can still be used for entries.

Future years inherit each category's entitlement until you change it for a particular year; later years then inherit that new amount. Carry-over is calculated automatically from the previous year's remaining balance, including changes to earlier leave. Unconfigured past-year balances start at zero. Older unused defaults may also display as zero when the current entitlement differs; enter the intended past-year amount to keep it. The setting for whether tentative entries count also applies when calculating carry-over.

> **Before deleting:** Deleting a category also deletes its entries and yearly allowances. A confirmation shows the number of affected entries.

## Holidays and festivals

Choose **Holidays** to select a region, add company holidays or optional festivals, and hide or restore holidays. Use the edit icon at the start of a row to change a holiday's date, name, or type. Region profiles do not necessarily include every local or observed holiday.

![Holidays dialog with selected rows, the repeat-year choice, and Copy selected button](./holidays.png)

*Select one or more rows to copy holidays. Select Take off separately for an optional festival you plan to use.*

![Holiday edit form showing date, name, type, Save changes, and Cancel](./holiday-edit.png)

- **Public holiday:** A holiday supplied by the selected regional profile.
- **Company holiday:** A mandatory day off you add yourself.
- **Festival option:** An optional festival that becomes a day off only when you choose **Take off**. Festival Holiday leave can be booked only on a listed optional festival date.

Selecting a festival creates a confirmed Festival Holiday entry. Hiding a selected festival removes that selection.

Select one or more holidays, or use **Select all**, then choose **Next year** or **Every future year** and choose **Copy selected**. Copies use the same month and day, so check festival dates and edit each year as needed; February 29 is skipped in non-leap years. Copied optional festivals are not booked automatically. **Stop repeat** prevents new future copies without removing existing ones; deleting an individual repeated holiday affects only that year.

## Bridge Days

**Opportunities** finds breaks of at least four days that include a holiday on a working day or a festival, and at least one ordinary leave day. Ordinary weekends alone are not suggested. Choose the category to use for ordinary leave with **Book suggestions as**.

The multiplier compares total days in the suggested break with the new leave days to book. Existing bookings in the suggested range are considered when applying the rules. A warning appears when the suggested category has insufficient balance.

![Example suggested break with separate general leave and festival dates, a multiplier, and a balance warning](./opportunities.png)

*Example suggestion. Review the leave dates and any balance warning before accepting.*

- **Strict:** Strict leave must be less than the number of mandatory holidays and non-working days in the suggested range.
- **Flexible:** Flexible leave can fill the gap: strict and flexible leave together may equal, but not exceed, those days.
- **Ignore:** That category is not counted in either leave-rule total.

Set each rule in **Manage categories**. **Accept** adds ordinary leave as tentative and selects any suggested festival holidays. Use **Bridge Days** in the toolbar to show or hide calendar markers.

## Settings and insights

Settings lets you change your display name, public holiday region, working week, date format, theme, first day of week, suggestion limit, and whether tentative leave counts against balances.

![Settings dialog with region, plan year, date format, theme, and working-week controls](./settings.png)

Clear a day in **Working week** to make it a week off. By default, the day is off every week. If it is only off in some weeks, choose **Off on selected weeks** and select those weeks of the month. For example, select **2nd** and **4th** for Saturday when the 1st, 3rd, and 5th Saturdays are working days. Changing the holiday region resets the working week to that region's default.

New display names can contain up to 12 characters. Longer names from older backups remain saved, but the toolbar shows only the first 12 characters.

**Plan year** is the 12-month period used for balances and quarterly summaries. Change its start month in Settings; use the arrows in the toolbar to switch years.

Insights summarizes booked days, remaining balances, the longest break, upcoming leave, and distribution by category, month, and quarter.

Next to **By type**, choose a month to see each category's working days and entry count for that month. A booking that spans two months appears in both, but only its days in the selected month count. **All** (the default) shows the full displayed plan year.

For **Festival Holiday**, each festival marked **Take off** counts as one leave day if you would normally work that day. A festival on a scheduled day off does not add a leave day.

**Distribution by month** shows leave days charged to tracked balances. A booking spanning two months contributes to each month separately. Half days count as 0.5, and tentative leave counts only when the corresponding balance setting is enabled.

![Insights panel showing booked days, remaining balance, category totals, and monthly and quarterly distribution](./insights.png)

## Backups and sharing

> **Your data stays local:** Planner data is stored in this browser on this device, not on a server. Another browser or site address will have its own data.

Use **Import/ Export** to save a full backup or export selected entries, holidays, a calendar, or the year grid. A full backup can be restored; PDF and image reports are not backups.

![Export tab with full backup and file format options](./export.png)

Full backup CSV files use section, record, path, type, and value columns. Entry and holiday CSV files use one row per item. Older backup CSV files can still be imported.

![Import and export dialog showing backup import options and the Merge checkbox](./transfer.png)

For a backup import, **Merge** updates matching records and retains other records. Turning Merge off replaces the existing planner data. Review the file and warning before importing.

Under **Share**, enter a plan name. The link opens a read-only snapshot of the displayed plan year named, for example, **Alex's Summer plans**. Detailed snapshots show the same month blocks, calendar colors, categories, holidays and bookings, including notes, destinations and half days. The side panel lists the shared categories and their colors; individual bookings are in the collapsed **Entries** section below the calendar. Uncheck **Include calendar details** to share only availability. Anyone with the link can read it; neither option includes leave balances.

When someone sends you a link, choose **Add to my planner** to keep their snapshot on this device. Use **Calendar** in the top bar to switch between **My calendar** and saved calendars from teammates, partners or friends. When there is not enough room in the top bar, **Calendar** is the first control to move into **More actions**; it returns to the top bar as soon as space allows. Nothing is merged into your own entries. **Remove calendar** removes only your saved copy. Edits do not sync; ask for a new link when the sender's plan changes.

![Share tab with the plan name, detail option, and Create link button](./share.png)

## Frequently asked questions

### Why is an opportunity missing?

Check that the break includes a holiday on a working day or a selected or available festival, lasts at least four days, and meets the category rules. Check the chosen booking category, existing leave, and the maximum leave days per suggestion.

### Why is a festival still a working day?

Optional festivals become days off only when selected. Open Holidays and choose **Take off** for the festival you want.

### Why does my remaining balance change?

Balances use working days in the selected plan year. Check entitlement, carry-over, confirmed entries, and whether tentative entries count in Settings. The app warns when a proposed booking exceeds the available balance.

### Can I use the planner offline?

After the app has loaded, your saved plan is available in this browser without a network connection. Keep a backup in case browser data is cleared or you move to another device.

### How do I move my plan to another browser or device?

Export a full backup from Import/ Export, then import it in the other browser. Review the merge or replace option before confirming.

### Who can see a shared plan?

Anyone with the read-only link can view the snapshot embedded in it. A link does not update when you later change your plan; create a new link to share an updated snapshot.

### What happens if I reset all data?

Reset all data in Settings removes local planner data. Export a full backup first if you may need it again.