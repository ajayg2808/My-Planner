import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'vite';

let server;
let transfer;
let database;
let repository;
let csv;
let backup;
let buildExportFilename;
let getWebsiteUrl;
let buildICS;
let share;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null },
  });
  transfer = await server.ssrLoadModule('/src/data/transfer.ts');
  database = await server.ssrLoadModule('/src/data/db.ts');
  repository = await server.ssrLoadModule('/src/data/repository.ts');
  csv = await server.ssrLoadModule('/src/data/csv.ts');
  ({ buildExportFilename, getWebsiteUrl } = await server.ssrLoadModule('/src/data/files.ts'));
  ({ buildICS } = await server.ssrLoadModule('/src/data/ics.ts'));
  share = await server.ssrLoadModule('/src/data/share.ts');
  backup = {
    app: 'my-planner', version: 1, exportedAt: '2026-11-27T00:00:00.000Z',
    settings: {
      ...database.DEFAULT_SETTINGS, displayName: 'Alex & <team>', workingWeek: [1],
      leaveLabelColors: { 'paid & <leave>': '#123456' }, deletedDefaultTypeIds: [],
    },
    dayTypes: database.DEFAULT_TYPES,
    entries: [{
      id: '001', typeId: 'vacation', start: '2026-12-01', end: '2026-12-02',
      halfDayStart: false, halfDayEnd: true, status: 'tentative',
      note: 'false, "休暇" & <break>\nSecond line\rThird line', destination: '',
      createdAt: 0, updatedAt: 1,
    }],
    holidays: [{
      id: 'false', date: '2026-12-25', name: 'Company & family',
      source: 'custom', regionCode: 'DE', hidden: false, optional: true, selected: false,
    }],
    balances: [],
  };
});

after(async () => { await server?.close(); });

test('share links retain the selected working week', () => {
  const workingWeek = [1, 2, 3, 4, 5, 6];
  const plan = share.buildSharedPlan({ name: 'Example', year: 2026, detailed: false, entries: backup.entries, types: backup.dayTypes, workingWeek });
  workingWeek.pop();
  assert.deepEqual(share.decodeSharedPlan(share.encodeSharedPlan(plan)).workingWeek, [1, 2, 3, 4, 5, 6]);
  assert.equal('weekOffRules' in plan, false);
  const weekOffRules = [{ weekday: 6, weeks: [2, 4] }];
  const partial = share.buildSharedPlan({ name: 'Example', year: 2026, detailed: false, entries: [], types: [], workingWeek: [1, 2, 3, 4, 5], weekOffRules });
  weekOffRules[0].weeks.push(5);
  assert.deepEqual(share.decodeSharedPlan(share.encodeSharedPlan(partial)).weekOffRules, [{ weekday: 6, weeks: [2, 4] }]);
});

test('detailed links share only this plan year and never serialize balances; availability omits private details', () => {
  const input = {
    owner: 'Alex', name: 'Spring plans', year: 2026, planYearStartMonth: 4, theme: 'dark', firstDayOfWeek: 0,
    entries: [...backup.entries, { ...backup.entries[0], typeId: 'wfa', start: '2027-03-31', end: '2027-04-03', destination: 'Studio' }],
    types: backup.dayTypes, holidays: [...backup.holidays, { ...backup.holidays[0], date: '2027-04-01' }],
    balances: [{ remaining: 99 }], workingWeek: [1, 2, 3, 4, 5],
  };
  const detailed = share.decodeSharedPlan(share.encodeSharedPlan(share.buildSharedPlan({ ...input, detailed: true })));
  assert.equal(share.sharedPlanName(detailed), "Alex's Spring plans");
  assert.equal(detailed.entries.length, 2);
  assert.equal(detailed.types.length, input.types.length);
  assert.deepEqual(detailed.entries[0].note, input.entries[0].note);
  assert.equal(detailed.entries[0].halfDayEnd, true);
  assert.equal(detailed.entries[1].end, '2027-03-31');
  assert.equal(detailed.entries[1].halfDayEnd, false);
  assert.equal(detailed.entries[1].destination, 'Studio');
  assert.deepEqual(detailed.holidays.map(h => h.date), ['2026-12-25']);
  assert.equal(detailed.theme, 'dark');
  assert.doesNotMatch(JSON.stringify(detailed), /remaining|entitlement|carryOver|balances/);
  const minimal = share.decodeSharedPlan(share.encodeSharedPlan(share.buildSharedPlan({ ...input, detailed: false })));
  assert.deepEqual(minimal.entries, [{ typeId: 'away', start: '2026-12-01', end: '2026-12-02', status: 'tentative', note: '' }]);
  assert.equal(minimal.holidays, undefined);
  assert.doesNotMatch(JSON.stringify(minimal), /General Leave|Studio|Company & family|entitlement/);
});

test('export filenames include the data type and padded local date for every format', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 0, 2, 0, 5) });
  const formats = {
    backup: ['csv', 'json', 'yaml', 'xml', 'pdf'],
    entries: ['csv', 'json', 'yaml', 'xml', 'pdf'],
    holidays: ['csv', 'json', 'yaml', 'xml', 'pdf'],
    calendar: ['ics'],
    grid: ['png', 'pdf'],
  };
  for (const [type, extensions] of Object.entries(formats)) {
    for (const extension of extensions) {
      assert.equal(buildExportFilename(type, extension), `my-planner-${type}-02-01-2026.${extension}`);
    }
  }
});

test('export filenames reflect the current date rather than retaining an earlier date', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 31, 23, 59) });
  assert.equal(buildExportFilename('backup', 'csv'), 'my-planner-backup-31-12-2026.csv');
  t.mock.timers.setTime(new Date(2027, 0, 1, 0, 1).getTime());
  assert.equal(buildExportFilename('backup', 'csv'), 'my-planner-backup-01-01-2027.csv');
});

test('website URLs follow the current host and deployment path without leaking query or share data', () => {
  for (const website of ['https://planner.example/', 'https://another.example/apps/my-planner/', 'http://localhost:5173/index.html']) {
    assert.equal(getWebsiteUrl(`${website}?private=secret#share=private-plan`), website);
  }
});

for (const format of ['yaml', 'json', 'csv', 'xml']) {
  test(`${format}: backup preserves holiday repeat rules and occurrence metadata`, async () => {
    const recurring = {
      ...backup,
      settings: { ...backup.settings, holidayCopyRules: [{ id: 'source', name: 'Festival', regionCode: 'DE', monthDay: '12-25', optional: true, startYear: 2027, excludedYears: [2028] }] },
      holidays: [{ ...backup.holidays[0], recurrenceId: 'source', recurrenceYear: 2027 }],
    };
    const text = await transfer.encodeTransfer('backup', format, recurring);
    assert.deepEqual(await transfer.decodeTransfer('backup', format, text), recurring);
  });

  test(`${format}: backup preserves automatic balance projection settings`, async () => {
    const projected = {
      ...backup,
      settings: { ...backup.settings, balanceCarryStartYear: 2026 },
      balances: [{ id: '2027:vacation', year: 2027, typeId: 'vacation', entitlement: 25, carryOver: 4, entitlementOverride: true }],
    };
    const text = await transfer.encodeTransfer('backup', format, projected);
    assert.deepEqual(await transfer.decodeTransfer('backup', format, text), projected);
  });

  test(`${format}: backup preserves configurable bridge-day rules`, async () => {
    const configured = {
      ...backup,
      dayTypes: backup.dayTypes.map((type, index) => ({
        ...type, bridgeRule: ['strict', 'flexible', 'ignore'][index % 3],
      })),
    };
    const text = await transfer.encodeTransfer('backup', format, configured);
    assert.deepEqual(await transfer.decodeTransfer('backup', format, text), configured);
  });

  test(`${format}: backup preserves partial week-off rules`, async () => {
    const configured = {
      ...backup,
      settings: {
        ...backup.settings,
        weekOffRules: [{ weekday: 0, weeks: [5] }, { weekday: 6, weeks: [2, 4] }],
      },
    };
    const text = await transfer.encodeTransfer('backup', format, configured);
    assert.deepEqual(await transfer.decodeTransfer('backup', format, text), configured);
  });

  test(`${format}: website metadata is included even for empty exports and does not change imported records`, async () => {
    const website = 'https://planner.example/team/planner/';
    const documents = {
      backup,
      entries: transfer.entriesDocument(backup.entries, backup.dayTypes, () => 1.5),
      holidays: transfer.holidaysDocument(backup.holidays),
    };
    for (const [kind, document] of Object.entries(documents)) {
      for (const value of [
        document,
        kind === 'backup' ? { ...document, entries: [], holidays: [] } : { [kind]: [] },
      ]) {
        const text = await transfer.encodeTransfer(kind, format, value, website);
        assert.ok(text.includes(website), `${kind} export must contain the deployment URL`);
        const decoded = await transfer.decodeTransfer(kind, format, text);
        assert.deepEqual(decoded, kind === 'backup' ? { ...value, website } : value);
      }
    }
  });

  test(`${format}: full backup round-trips nested settings, scalar types and empty/singleton lists`, async () => {
    const text = await transfer.encodeTransfer('backup', format, backup);
    const restored = await transfer.decodeTransfer('backup', format, text);
    assert.deepEqual(restored, backup);
    const empty = { ...backup, entries: [], holidays: [] };
    assert.deepEqual(
      await transfer.decodeTransfer('backup', format, await transfer.encodeTransfer('backup', format, empty)),
      empty,
    );
  });

  test(`${format}: entries and holidays export back into importable records`, async () => {
    const entries = transfer.entriesDocument(backup.entries, backup.dayTypes, () => 1.5);
    const decodedEntries = await transfer.decodeTransfer(
      'entries', format, await transfer.encodeTransfer('entries', format, entries),
    );
    assert.deepEqual(decodedEntries, entries);
    assert.deepEqual(transfer.entryDrafts(decodedEntries, backup.dayTypes), {
      rows: [{
        typeId: 'vacation', start: '2026-12-01', end: '2026-12-02',
        halfDayStart: false, halfDayEnd: true, status: 'tentative',
        note: backup.entries[0].note, destination: '',
      }],
      skipped: 0, errors: [],
    });
    const holidays = transfer.holidaysDocument(backup.holidays);
    const decodedHolidays = await transfer.decodeTransfer(
      'holidays', format, await transfer.encodeTransfer('holidays', format, holidays),
    );
    assert.deepEqual(decodedHolidays, holidays);
    assert.deepEqual(transfer.holidayDrafts(decodedHolidays).rows, [{
      date: '2026-12-25', name: 'Company & family', optional: true, selected: false,
    }]);
  });
}

test('CSV website metadata is not imported as an entry or mistaken for text inside a note', async () => {
  const entry = { ...backup.entries[0], note: 'First line\n# website,not metadata\nLast line' };
  const document = transfer.entriesDocument([entry], backup.dayTypes, () => 1.5);
  const text = await transfer.encodeTransfer('entries', 'csv', document, 'https://planner.example/path,with-comma/');
  const review = await transfer.prepareImport('entries', 'csv', text, backup.dayTypes);
  assert.equal(review.skipped, 0);
  assert.equal(review.data.length, 1);
  assert.equal(review.data[0].note, entry.note);
});

test('entry and holiday CSV exports use a consistent website column', async () => {
  const website = 'https://planner.example/';
  for (const [kind, header] of [['entries', csv.ENTRY_CSV_HEADER], ['holidays', csv.HOLIDAY_CSV_HEADER]]) {
    for (const document of [
      kind === 'entries' ? transfer.entriesDocument(backup.entries, backup.dayTypes, () => 1.5) : transfer.holidaysDocument(backup.holidays),
      { [kind]: [] },
    ]) {
      const text = await transfer.encodeTransfer(kind, 'csv', document, website);
      const rows = csv.parseCsv(text);
      assert.deepEqual(rows[0], [...header, 'website']);
      assert.ok(rows.every((row) => row.length === rows[0].length));
      assert.ok(rows.slice(1).every((row) => row[row.length - 1] === website));
      assert.deepEqual(await transfer.decodeTransfer(kind, 'csv', text), document);
    }
  }
});

test('legacy CSV website metadata rows remain importable', async () => {
  for (const [kind, document] of [
    ['entries', transfer.entriesDocument(backup.entries, backup.dayTypes, () => 1.5)],
    ['holidays', transfer.holidaysDocument(backup.holidays)],
  ]) {
    const body = await transfer.encodeTransfer(kind, 'csv', document);
    const oldCsv = `${csv.toCsv([['# website', 'https://planner.example/']])}\r\n${body}`;
    assert.deepEqual(await transfer.decodeTransfer(kind, 'csv', oldCsv), document);
  }
});

test('full backup CSV stores values in CSV columns without embedded JSON', async () => {
  const text = await transfer.encodeTransfer('backup', 'csv', backup, 'https://planner.example/');
  const rows = csv.parseCsv(text);
  assert.deepEqual(rows[0], ['section', 'record', 'path', 'type', 'value']);
  assert.ok(rows.every((row) => row.length === rows[0].length));
  assert.ok(rows.some((row) => row[0] === 'settings' && row[2] === '/displayName' && row[4] === 'Alex & <team>'));
  assert.ok(rows.some((row) => row[0] === 'entries' && row[2] === '/note' && row[4] === backup.entries[0].note));
  assert.ok(rows.some((row) => row[0] === 'metadata' && row[2] === '/website' && row[4] === 'https://planner.example/'));
  assert.ok(!rows.some((row) => row[3] === 'json'));
  assert.deepEqual(await transfer.decodeTransfer('backup', 'csv', text), { ...backup, website: 'https://planner.example/' });
});

test('previous JSON-in-CSV backups remain importable', async () => {
  const { settings, dayTypes, entries, holidays, balances, ...metadata } = backup;
  const legacy = csv.toCsv([
    ['section', 'data'],
    ...Object.entries({ metadata, settings, dayTypes, entries, holidays, balances })
      .map(([section, data]) => [section, JSON.stringify(data)]),
  ]);
  assert.deepEqual(await transfer.decodeTransfer('backup', 'csv', legacy), backup);
});

test('backup CSV preserves nested keys, empty containers and literal text', async () => {
  const complex = {
    ...backup,
    settings: { ...backup.settings, leaveLabelColors: { 'paid/~custom': '#123456', '': '#abcdef' } },
    extra: { emptyObject: {}, emptyArray: [], nested: [{ text: '{"literal":true}', values: [0, false, null, ''] }] },
  };
  const text = await transfer.encodeTransfer('backup', 'csv', complex);
  assert.deepEqual(await transfer.decodeTransfer('backup', 'csv', text), complex);
});

test('backup CSV rejects malformed, duplicated or incomplete rows', async () => {
  const rows = csv.parseCsv(await transfer.encodeTransfer('backup', 'csv', backup));
  const invalidCases = [
    [...rows, rows[1]],
    rows.filter((row) => row[0] !== 'balances'),
    rows.map((row) => row[0] === 'settings' && row[2] === '/onboarded' ? [...row.slice(0, 4), 'not-a-boolean'] : row),
    [...rows, ['settings', '', '/missing/child', 'string', 'value']],
    [...rows, ['entries', '999', '', 'object', '']],
    [...rows, ['settings', '', '/workingWeek/4', 'number', '4']],
    [...rows, ['settings', '', '/bad~2path', 'string', 'value']],
  ];
  for (const invalid of invalidCases) {
    await assert.rejects(transfer.decodeTransfer('backup', 'csv', csv.toCsv(invalid)), /backup CSV/i);
  }
});

test('backup CSV does not pollute object prototypes', async () => {
  const rows = csv.parseCsv(await transfer.encodeTransfer('backup', 'csv', backup));
  rows.push(['settings', '', '/__proto__', 'object', '']);
  rows.push(['settings', '', '/__proto__/polluted', 'boolean', 'true']);
  try {
    const restored = await transfer.decodeTransfer('backup', 'csv', csv.toCsv(rows));
    assert.equal(Object.getPrototypeOf(restored.settings), Object.prototype);
  } catch (error) {
    assert.ok(error instanceof Error);
  }
  assert.equal({}.polluted, undefined);
});

test('calendar exports include website links for empty calendars and events without changing event identity', () => {
  const website = `https://planner.example/${'deployment-path/'.repeat(6)}`;
  for (const entries of [[], backup.entries]) {
    const calendar = buildICS(entries, backup.dayTypes, 'My Planner 2026', website).replace(/\r\n /g, '');
    assert.equal(calendar.split(`URL:${website}\r\n`).length - 1, 1 + entries.length);
    if (entries.length) assert.match(calendar, /UID:001@annual-planner\r\n/);
  }
});

test('imports human-written YAML and legacy CSV with optional columns', async () => {
  const yaml = await transfer.decodeTransfer('entries', 'yaml', `
entries:
  - start: 2026-12-01
    end: 2026-12-02
    type: vacation
    half_day_start: true
    note: "Planning: leave"
`);
  assert.equal(transfer.entryDrafts(yaml, backup.dayTypes).rows[0].halfDayStart, true);
  const legacy = await transfer.decodeTransfer('holidays', 'csv', '\uFEFF Date , Name , Optional \r\n2026-12-25,"Company, day",yes');
  assert.deepEqual(transfer.holidayDrafts(legacy).rows, [{
    date: '2026-12-25', name: 'Company, day', optional: true, selected: false,
  }]);
});

test('rejects malformed files, wrong datasets and incomplete backup CSV', async () => {
  await assert.rejects(transfer.decodeTransfer('backup', 'json', '{"app":'), SyntaxError);
  await assert.rejects(transfer.decodeTransfer('entries', 'yaml', 'entries: [\n'), /Invalid YAML/);
  await assert.rejects(transfer.decodeTransfer('entries', 'xml', '<planner><field></planner>'), /Invalid XML/);
  await assert.rejects(transfer.decodeTransfer('entries', 'xml', '<!DOCTYPE planner><planner/>'), /not supported/);
  await assert.rejects(transfer.decodeTransfer('entries', 'json', '{"holidays":[]}'), /entries/);
  await assert.rejects(transfer.decodeTransfer('backup', 'csv', 'section,data\r\nsettings,{}'), /missing a section/);
  assert.throws(() => csv.parseCsv('start,note\n2026-12-01,"unterminated'), /unclosed quoted/);
});

test('invalid backups are rejected before any destructive storage access', async (t) => {
  const transaction = t.mock.method(database.db, 'transaction', async () => {});
  for (const invalid of [
    { ...backup, version: 2 },
    { ...backup, entries: {} },
    { ...backup, settings: null },
    { ...backup, entries: [{ ...backup.entries[0], start: '2026-02-30' }] },
    { ...backup, entries: [{ ...backup.entries[0], typeId: 'missing' }] },
    { ...backup, entries: [...backup.entries, ...backup.entries] },
  ]) {
    await assert.rejects(repository.importBackup(invalid, 'replace'), /Invalid backup/);
  }
  assert.equal(transaction.mock.callCount(), 0);
});

test('unknown categories, invalid status and reversed dates are reported rather than silently changed', () => {
  const result = csv.parseEntriesCsv(
    'start,end,type,status\n2026-12-01,2026-12-02,unknown,confirmed\n2026-12-01,2026-12-02,vacation,invalid\n2026-12-03,2026-12-01,vacation,confirmed',
    backup.dayTypes,
  );
  assert.equal(result.rows.length, 0);
  assert.equal(result.skipped, 3);
  assert.equal(result.errors.length, 3);
});

test('PDF report content includes selected records and all backup sections', () => {
  const entries = transfer.entriesDocument(backup.entries, backup.dayTypes, () => 1.5);
  const report = transfer.transferReport('entries', entries);
  assert.equal(report.length, 1);
  assert.match(report[0].rows[0], /working days: 1.5/);
  assert.match(report[0].rows[0], /休暇/);
  const fullReport = transfer.transferReport('backup', backup);
  assert.deepEqual(fullReport.map((section) => section.title), ['Settings', 'Categories', 'Balances', 'Holidays', 'Entries']);
  assert.equal(fullReport[4].rows.length, backup.entries.length);
});

test('backup review reports contents without writing to storage', async (t) => {
  const transaction = t.mock.method(database.db, 'transaction', async () => {});
  const review = await transfer.prepareImport('backup', 'json', JSON.stringify(backup), backup.dayTypes);
  assert.equal(review.kind, 'backup');
  assert.deepEqual(review.data, backup);
  assert.deepEqual(review.summary, [
    { label: 'Settings', count: 1 },
    { label: 'Categories', count: backup.dayTypes.length },
    { label: 'Balances', count: 0 },
    { label: 'Holidays', count: 1 },
    { label: 'Entries', count: 1 },
  ]);
  assert.equal(transaction.mock.callCount(), 0);
});

test('entry review exposes skipped rows and only stages valid records', async () => {
  const review = await transfer.prepareImport('entries', 'csv',
    'start,end,type\n2026-12-01,2026-12-02,vacation\nbad-date,2026-12-02,vacation', backup.dayTypes);
  assert.equal(review.kind, 'entries');
  assert.deepEqual(review.summary, [{ label: 'Entries', count: 1 }]);
  assert.equal(review.data.length, 1);
  assert.equal(review.skipped, 1);
  assert.match(review.issues[0], /invalid dates/);
});

test('empty or mismatched files cannot reach the ready-to-import state', async () => {
  await assert.rejects(transfer.prepareImport('entries', 'json', '{"entries":[]}', backup.dayTypes), /no data rows/i);
  await assert.rejects(transfer.prepareImport('holidays', 'json', '{"entries":[]}', backup.dayTypes), /holidays/);
  await assert.rejects(transfer.prepareImport('backup', 'json', '{"entries":[]}', backup.dayTypes), /Not a My Planner backup/);
});
