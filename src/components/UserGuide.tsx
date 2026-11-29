const sections = [
  { id: 'guide-start', label: 'Getting started' },
  { id: 'guide-calendar', label: 'Calendar and entries' },
  { id: 'guide-balances', label: 'Categories and balances' },
  { id: 'guide-holidays', label: 'Holidays and festivals' },
  { id: 'guide-opportunities', label: 'Bridge Days' },
  { id: 'guide-settings', label: 'Settings and insights' },
  { id: 'guide-data', label: 'Backups and sharing' },
  { id: 'guide-faq', label: 'FAQs' },
];

export function UserGuide() {
  return (
    <div className="guide">
      <header className="guide__header">
        <p className="guide__eyebrow">My Planner</p>
        <h2>User guide</h2>
        <p>Plan your time off, understand your balance, and keep your data in your control.</p>
      </header>

      <div className="guide__layout">
        <nav className="guide__nav" aria-label="Guide sections">
          <strong>On this page</strong>
          <ul>
            {sections.map((section) => <li key={section.id}><a href={`#${section.id}`}>{section.label}</a></li>)}
          </ul>
        </nav>

        <article className="guide__content">
          <section id="guide-start" className="guide__section">
            <h3>Getting started</h3>
            <ol>
              <li>Choose a public holiday region and working week in Settings. Add company holidays or optional festivals under Holidays.</li>
              <li>Open Balances and select Manage categories to review your leave types, entitlements, carry-over, and suggestion rules.</li>
              <li>Select dates on the year calendar or choose New entry. Choose a leave type and status, then save the entry.</li>
              <li>Open Opportunities to explore suggested time off, or Insights to review your year.</li>
            </ol>
          </section>

          <section id="guide-calendar" className="guide__section">
            <h3>Calendar and entries</h3>
            <p>Use Year for the calendar or List to find and edit entries. Select a day or drag across a range to open the entry editor. Double-click an existing entry to edit it.</p>
            <dl className="guide__terms">
              <div><dt>Leave category</dt><dd>A type of entry, such as General Leave or Earned Leave. Its color appears on the calendar.</dd></div>
              <div><dt>Confirmed</dt><dd>A booking you have committed to. Confirmed working days count against a tracked balance.</dd></div>
              <div><dt>Tentative</dt><dd>A provisional booking. Settings determines whether it counts against your remaining balance.</dd></div>
              <div><dt>Half day</dt><dd>Use the first-day or last-day option to book half a working day. Non-working days and holidays do not consume ordinary leave balance.</dd></div>
            </dl>
            <p>Entries can include a destination and note. The editor warns about overlaps and insufficient balances; overlapping entries of the same type are not allowed.</p>
          </section>

          <section id="guide-balances" className="guide__section">
            <h3>Categories and balances</h3>
            <p>In Balances, select Manage categories to add, rename, recolor, or delete a category and set its allowance for the displayed plan year.</p>
            <dl className="guide__terms">
              <div><dt>Entitlement</dt><dd>The number of days available for that category in the plan year.</dd></div>
              <div><dt>Carry-over</dt><dd>Future years carry forward the previous year's remaining balance, or zero if overdrawn. Entitlements are inherited until changed.</dd></div>
              <div><dt>Taken, planned, tentative</dt><dd>Taken is confirmed leave before today; planned is confirmed leave from today onward. Tentative leave is shown separately.</dd></div>
              <div><dt>Remaining</dt><dd>Total available minus taken and planned days, and tentative days if that setting is enabled.</dd></div>
              <div><dt>Tracks balance</dt><dd>Controls whether the category has an allowance. A category without balance tracking can still be used for entries.</dd></div>
            </dl>
            <p>Deleting a category also deletes its entries and yearly allowances. A confirmation shows the number of affected entries.</p>
          </section>

          <section id="guide-holidays" className="guide__section">
            <h3>Holidays and festivals</h3>
            <p>Choose Holidays to select a region, add company holidays or optional festivals, and hide or restore holidays. Region profiles do not necessarily include every local or observed holiday.</p>
            <dl className="guide__terms">
              <div><dt>Public holiday</dt><dd>A holiday supplied by the selected regional profile.</dd></div>
              <div><dt>Company holiday</dt><dd>A mandatory day off you add yourself.</dd></div>
              <div><dt>Festival option</dt><dd>An optional festival that becomes a day off only when you choose Take off. Festival Holiday leave can be booked only on a listed optional festival date.</dd></div>
            </dl>
            <p>Selecting a festival creates a confirmed Festival Holiday entry. Hiding a selected festival removes that selection.</p>
          </section>

          <section id="guide-opportunities" className="guide__section">
            <h3>Bridge Days</h3>
            <p>Opportunities finds breaks of at least four days that include a weekday holiday or festival and at least one ordinary leave day. Ordinary weekends alone are not suggested. Choose the category to use for ordinary leave with Book suggestions as.</p>
            <p>The multiplier compares total days in the suggested break with the new leave days to book. Existing bookings in the suggested range are considered when applying the rules. A warning appears when the suggested category has insufficient balance.</p>
            <dl className="guide__terms">
              <div><dt>Strict</dt><dd>Strict leave must be less than the number of mandatory holidays and non-working days in the suggested range.</dd></div>
              <div><dt>Flexible</dt><dd>Flexible leave can fill the gap: strict and flexible leave together may equal, but not exceed, those days.</dd></div>
              <div><dt>Ignore</dt><dd>That category is not counted in either leave-rule total.</dd></div>
            </dl>
            <p>Set each rule in Manage categories. Accept adds ordinary leave as tentative and selects any suggested festival holidays. Use Bridge Days in the toolbar to show or hide calendar markers.</p>
          </section>

          <section id="guide-settings" className="guide__section">
            <h3>Settings and insights</h3>
            <p>Settings lets you change your display name, public holiday region, working week, date format, theme, first day of week, suggestion limit, and whether tentative leave counts against balances.</p>
            <p><strong>Plan year</strong> is the 12-month period used for balances and quarterly summaries. Change its start month in Settings; use the arrows in the toolbar to switch years.</p>
            <p>Insights summarizes booked days, remaining balances, the longest break, upcoming leave, and distribution by category, month, and quarter.</p>
          </section>

          <section id="guide-data" className="guide__section">
            <h3>Backups and sharing</h3>
            <p>Your planner data is stored in this browser on this device, not on a server. Data is tied to the browser and site address; another browser or address will have its own data.</p>
            <p>Use Import/ Export to save a full backup or export selected entries, holidays, a calendar, or the year grid. A full backup can be restored; PDF and image reports are not backups.</p>
            <p>For a backup import, Merge updates matching records and retains other records. Turning Merge off replaces the existing planner data. Review the file and warning before importing.</p>
            <p>Share creates a read-only link containing the plan snapshot. Anyone with the link can view it. You can choose whether to include category names and notes or share availability only.</p>
          </section>

          <section id="guide-faq" className="guide__section">
            <h3>Frequently asked questions</h3>
            <div className="guide__faq">
              <details><summary>Why is an opportunity missing?</summary><p>Check that the break includes a weekday holiday or selected or available festival, lasts at least four days, and meets the category rules. Check the chosen booking category, existing leave, and the maximum leave days per suggestion.</p></details>
              <details><summary>Why is a festival still a working day?</summary><p>Optional festivals become days off only when selected. Open Holidays and choose Take off for the festival you want.</p></details>
              <details><summary>Why does my remaining balance change?</summary><p>Balances use working days in the selected plan year. Check entitlement, carry-over, confirmed entries, and whether tentative entries count in Settings. The app warns when a proposed booking exceeds the available balance.</p></details>
              <details><summary>Can I use the planner offline?</summary><p>After the app has loaded, your saved plan is available in this browser without a network connection. Keep a backup in case browser data is cleared or you move to another device.</p></details>
              <details><summary>How do I move my plan to another browser or device?</summary><p>Export a full backup from Import/ Export, then import it in the other browser. Review the merge or replace option before confirming.</p></details>
              <details><summary>Who can see a shared plan?</summary><p>Anyone with the read-only link can view the snapshot embedded in it. A link does not update when you later change your plan; create a new link to share an updated snapshot.</p></details>
              <details><summary>What happens if I reset all data?</summary><p>Reset all data in Settings removes local planner data. Export a full backup first if you may need it again.</p></details>
            </div>
          </section>
        </article>
      </div>
    </div>
  );
}