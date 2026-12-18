# Data and Transfers

[Project overview](../../README.md) | [User guide](../uder-guide/user-guide.md) | [Development](../development/setup-and-architecture.md)

## Local data

My Planner stores data in IndexedDB in the browser. Data belongs to the browser origin: changing the domain, protocol, or port creates a separate store. Export a backup before moving to another origin or clearing browser data. The service worker caches previously loaded resources for offline use.

| Store | Key | Contents |
| --- | --- | --- |
| `entries` | `id` | Dated entries; the plan year is derived from their dates. |
| `holidays` | `id` | Generated and custom holidays, including hidden overrides. |
| `balances` | `${year}:${typeId}` | Entitlement and carry-over per plan year. |
| `dayTypes` | `id` | Leave categories and their properties. |
| `settings` | `settings` | Planner preferences. |
| `team` | `id` | Imported read-only team availability. |

Future plan-year balances are calculated from the previous year's remaining balance, clamped to zero, plus the inherited entitlement. An explicit entitlement change takes effect in that year and is inherited by later years. Tentative leave is included when the corresponding setting is enabled. Missing past-year balances start at zero; existing past-year balances are preserved. Previously stored future balance records are retained, but their values are recalculated unless the entitlement is explicitly changed. The projection baseline and entitlement edits are included in backups.

Older versions could create default entitlement records for past years without an edit marker. When such a record has no entries or carry-over and differs from the current entitlement, the planner displays zero without changing the saved record. An old manual entry equal to the default cannot be distinguished from an automatic default; re-enter the intended entitlement in that year to mark it as explicit.

## Holidays

The built-in rule-based profiles cover Germany, the UK, the USA, India, France, the Netherlands, Spain, Italy, and the UAE, as well as a no-holidays option. Rules support any year. Lunar or regional festivals and weekend substitution days are not generated; add them as custom holidays when needed. Each profile includes a note about its coverage.

## Backups and imports

Use **Import/ Export** to choose a data type and format. A full backup covers settings, categories, balances, holidays, and entries across all years; it does not include imported team availability. Holiday and entry exports cover the selected plan year.

Imports can be reviewed before applying changes. Full backups merge by default; disabling merge replaces the current planner data. Invalid backups are rejected before existing data is replaced. Import holidays before entries that refer to optional festivals, and select the appropriate region before importing company holidays or festivals.

Files are parsed locally. Existing `annual-planner` backups remain supported, and older entry and holiday CSVs can still be imported. The IndexedDB name and calendar event UID suffix retain `annual-planner` for compatibility.

## Formats

- **CSV, JSON, YAML, and XML** support full backups, entries, and holidays. CSV is the default.
- **PDF** provides a readable report and is not a restorable backup.
- **ICS** exports calendar events. The year grid can be exported as PNG or PDF.

Export filenames use `my-planner-<type>-<dd-mm-yyyy>.<ext>`, where the type is `backup`, `holidays`, `entries`, `calendar`, or `grid`, and the date is the local export date.

Full backup CSV uses `section,record,path,type,value` rows rather than embedded JSON. Paths use JSON Pointer escaping (`~0` for `~` and `~1` for `/`), and record indexes preserve list order. Older `section,data` JSON-in-CSV backups remain importable. Holiday and entry CSVs use one row per item.

JSON and YAML backups contain the backup object; entry and holiday exports contain `entries` and `holidays` arrays respectively. XML uses a `<planner type="object">` root with named `<field>` elements, `<item>` array elements, and explicit value types. DTD and entity declarations are rejected.

Exports include the current website URL without query strings or share tokens. Entry and holiday CSVs use a `website` column, including an otherwise-empty row for empty exports; older `# website,<url>` metadata rows remain importable. Backup CSV stores it in the metadata section, and JSON, YAML, and XML use a top-level `website` field. Calendar exports include the URL for the calendar and events. PDF reports include a clickable website link in the first-page header; year-grid PNGs show the link as text.

## Sharing

Read-only share links carry a snapshot of the displayed plan year in the URL fragment (`#share=...`); the plan is not uploaded or synchronized. The fragment is encoded, not encrypted. Anyone with the link can read it. Detailed links include the sender's display name, plan name, calendar settings, categories and colors, effective holidays and entries (including notes, destinations and half days). Availability-only links omit categories, holidays, destinations and notes and include only away entries. Neither format includes allowances, carry-over, remaining balances or other saved calendars.

**Add to my planner** stores the snapshot in the recipient's local `team` table. The calendar selector switches views without importing entries into the recipient's plan. Older links without a sender name keep their original plan name.