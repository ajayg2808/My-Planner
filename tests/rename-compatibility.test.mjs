import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'vite';

let server;
let database;
let repository;
let buildICS;
let validateBackup;
let suggestCategoryColor;
let truncateDisplayName;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null },
  });
  database = await server.ssrLoadModule('/src/data/db.ts');
  repository = await server.ssrLoadModule('/src/data/repository.ts');
  ({ buildICS } = await server.ssrLoadModule('/src/data/ics.ts'));
  ({ validateBackup } = await server.ssrLoadModule('/src/data/backupValidation.ts'));
  ({ suggestCategoryColor } = await server.ssrLoadModule('/src/domain/color.ts'));
  ({ truncateDisplayName } = await server.ssrLoadModule('/src/domain/displayName.ts'));
});

after(async () => {
  await server?.close();
});

test('category color suggestions avoid existing colors and continue beyond the base palette', () => {
  const colors = database.DEFAULT_TYPES.map((type) => type.color);
  assert.equal(suggestCategoryColor(colors), '#e59a7a');
  for (let index = 0; index < 50; index++) {
    const suggested = suggestCategoryColor(colors);
    assert.match(suggested, /^#[0-9a-f]{6}$/);
    assert.ok(!colors.some((color) => color.toLowerCase() === suggested));
    colors.push(suggested);
  }
  assert.notEqual(suggestCategoryColor(['#E59A7A']), '#e59a7a');
});

test('display names are limited without splitting Unicode characters', () => {
  assert.equal(truncateDisplayName('abcdefghijklmnop'), 'abcdefghijkl');
  assert.equal(truncateDisplayName('abcdefghijk😀'), 'abcdefghijk');
  assert.equal(truncateDisplayName('abcdefghij😀extra'), 'abcdefghij😀');
});

test('editing a selected festival updates its linked entry and preserves its identity', async (t) => {
  const { db } = database;
  const holiday = { id: 'festival', date: '2026-12-01', name: 'Old', source: 'custom', regionCode: 'IN', hidden: false, optional: true, selected: true };
  const linked = { id: 'entry', festivalHolidayId: holiday.id, start: holiday.date, end: holiday.date, note: holiday.name, status: 'tentative' };
  t.mock.method(db, 'transaction', async (...args) => args.at(-1)());
  t.mock.method(db.holidays, 'get', async () => holiday);
  const putHoliday = t.mock.method(db.holidays, 'put', async () => {});
  t.mock.method(db.holidays, 'where', () => ({ equals: () => ({ filter: () => ({ first: async () => undefined }) }) }));
  t.mock.method(db.dayTypes, 'filter', () => ({ first: async () => ({ id: 'festival-type' }) }));
  t.mock.method(db.entries, 'where', () => ({ equals: () => ({ filter: (predicate) => ({ first: async () => predicate(linked) ? linked : undefined }) }) }));
  const putEntry = t.mock.method(db.entries, 'put', async () => {});
  assert.equal(await repository.updateHoliday(holiday.id, { date: '2026-12-03', name: ' New ', optional: true }), true);
  assert.deepEqual(putHoliday.mock.calls[0].arguments[0], { ...holiday, date: '2026-12-03', name: 'New' });
  assert.deepEqual(putEntry.mock.calls[0].arguments[0], { ...linked, start: '2026-12-03', end: '2026-12-03', note: 'New', updatedAt: putEntry.mock.calls[0].arguments[0].updatedAt });
  assert.equal(await repository.updateHoliday(holiday.id, { date: '2026-02-30', name: 'Invalid', optional: true }), false);
});

test('converting a selected festival to a company holiday removes its legacy entry', async (t) => {
  const { db } = database;
  const holiday = { id: 'festival', date: '2026-12-01', name: 'Festival', source: 'region', regionCode: 'IN', hidden: false, optional: true, selected: true };
  const linked = { id: 'legacy-entry', start: holiday.date, end: holiday.date };
  t.mock.method(db, 'transaction', async (...args) => args.at(-1)());
  t.mock.method(db.holidays, 'get', async () => holiday);
  t.mock.method(db.holidays, 'where', () => ({ equals: () => ({ filter: () => ({ first: async () => undefined }) }) }));
  const putHoliday = t.mock.method(db.holidays, 'put', async () => {});
  t.mock.method(db.dayTypes, 'filter', () => ({ first: async () => ({ id: 'festival-type' }) }));
  t.mock.method(db.entries, 'where', () => ({ equals: () => ({ filter: (predicate) => ({ first: async () => predicate(linked) ? linked : undefined }) }) }));
  const deleteEntry = t.mock.method(db.entries, 'delete', async () => {});
  assert.equal(await repository.updateHoliday(holiday.id, { date: holiday.date, name: 'Company day', optional: false }), true);
  assert.deepEqual(putHoliday.mock.calls[0].arguments[0], { ...holiday, name: 'Company day', optional: false, selected: false, edited: true });
  assert.deepEqual(deleteEntry.mock.calls[0].arguments, [linked.id]);
});

test('copies multiple holidays once and stores future repetition without booking festivals', async (t) => {
  const { db, DEFAULT_SETTINGS } = database;
  let settings = { ...DEFAULT_SETTINGS, regionCode: 'DE' };
  const holidays = [
    { id: 'festival', date: '2026-03-20', name: 'Spring festival', source: 'custom', regionCode: 'DE', hidden: false, optional: true, selected: true },
    { id: 'company', date: '2026-07-14', name: 'Company day', source: 'custom', regionCode: 'DE', hidden: false, optional: false },
  ];
  t.mock.method(db, 'transaction', async (...args) => args.at(-1)());
  t.mock.method(db.settings, 'get', async () => settings);
  t.mock.method(db.settings, 'put', async (value) => { settings = value; });
  t.mock.method(db.holidays, 'toArray', async () => [...holidays]);
  t.mock.method(db.holidays, 'bulkPut', async (rows) => {
    for (const row of rows) {
      const index = holidays.findIndex((holiday) => holiday.id === row.id);
      if (index < 0) holidays.push(row);
      else holidays[index] = row;
    }
  });
  assert.deepEqual(await repository.copyHolidays(['festival', 'company'], 'next'), { copied: 2, skipped: 0 });
  assert.equal(holidays.find((holiday) => holiday.date === '2027-03-20').selected, false);
  assert.equal(holidays.find((holiday) => holiday.date === '2027-07-14').optional, false);
  assert.deepEqual(await repository.copyHolidays(['festival', 'company'], 'next'), { copied: 0, skipped: 2 });
  assert.deepEqual(await repository.copyHolidays(['festival', 'company'], 'future'), { copied: 2, skipped: 0 });
  assert.equal(settings.holidayCopyRules.length, 2);
  assert.equal(holidays.find((holiday) => holiday.date === '2027-03-20').recurrenceId, 'festival');
  assert.equal(holidays.find((holiday) => holiday.date === '2027-07-14').recurrenceYear, 2027);
  assert.deepEqual(await repository.copyHolidays(['festival'], 'future'), { copied: 0, skipped: 1 });
  await repository.stopHolidayCopy('festival');
  assert.deepEqual(settings.holidayCopyRules.map((rule) => rule.id), ['company']);
});

test('deleting a repeated occurrence excludes only its original year', async (t) => {
  const { db, DEFAULT_SETTINGS } = database;
  const holiday = { id: 'occurrence', date: '2028-03-22', name: 'Company day', source: 'custom', regionCode: 'DE', hidden: false, optional: false, recurrenceId: 'original', recurrenceYear: 2028 };
  const rule = { id: 'original', name: 'Company day', regionCode: 'DE', monthDay: '03-20', optional: false, startYear: 2027, excludedYears: [] };
  t.mock.method(db, 'transaction', async (...args) => args.at(-1)());
  t.mock.method(db.holidays, 'get', async () => holiday);
  t.mock.method(db.settings, 'get', async () => ({ ...DEFAULT_SETTINGS, holidayCopyRules: [rule] }));
  const putSettings = t.mock.method(db.settings, 'put', async () => {});
  const remove = t.mock.method(db.holidays, 'delete', async () => {});
  await repository.deleteHoliday(holiday.id);
  assert.deepEqual(putSettings.mock.calls[0].arguments[0].holidayCopyRules[0].excludedYears, [2028]);
  assert.deepEqual(remove.mock.calls[0].arguments, ['occurrence']);
});

test('rejects new overlong display names without changing stored settings', async (t) => {
  const get = t.mock.method(database.db.settings, 'get', async () => database.DEFAULT_SETTINGS);
  const put = t.mock.method(database.db.settings, 'put', async () => {});
  await assert.rejects(repository.updateSettings({ displayName: 'thirteenchars' }), /12 characters/);
  assert.equal(get.mock.callCount(), 0);
  assert.equal(put.mock.callCount(), 0);
});

test('preserves a legacy long display name when changing unrelated settings', async (t) => {
  const { db, DEFAULT_SETTINGS, DEFAULT_TYPES } = database;
  const legacy = { ...DEFAULT_SETTINGS, displayName: 'A previously saved long display name' };
  t.mock.method(db.settings, 'get', async () => legacy);
  t.mock.method(db.dayTypes, 'toArray', async () => DEFAULT_TYPES);
  const put = t.mock.method(db.settings, 'put', async () => {});
  await repository.updateSettings({ theme: 'dark' });
  assert.equal(put.mock.calls[0].arguments[0].displayName, legacy.displayName);
});

const entry = {
  id: 'existing-entry',
  typeId: 'vacation',
  start: '2026-12-01',
  end: '2026-12-02',
  halfDayStart: false,
  halfDayEnd: false,
  status: 'confirmed',
  note: 'Saved before the rename',
  destination: '',
  createdAt: 1,
  updatedAt: 1,
};

test('new backups use the new identity without changing saved entries', async (t) => {
  const { db, DEFAULT_SETTINGS, DEFAULT_TYPES } = database;
  t.mock.method(db.settings, 'get', async () => DEFAULT_SETTINGS);
  t.mock.method(db.dayTypes, 'toArray', async () => DEFAULT_TYPES);
  t.mock.method(db.entries, 'toArray', async () => [entry]);
  t.mock.method(db.holidays, 'toArray', async () => []);
  t.mock.method(db.balances, 'toArray', async () => []);

  const backup = await repository.exportBackup();
  assert.equal(backup.app, 'my-planner');
  assert.equal(backup.version, 1);
  assert.deepEqual(backup.entries, [entry]);
});

test('older backups without a display name remain valid', () => {
  const { displayName: _displayName, ...legacySettings } = database.DEFAULT_SETTINGS;
  const legacyBackup = {
    app: 'my-planner', version: 1, exportedAt: '2026-11-24T00:00:00.000Z',
    settings: legacySettings, dayTypes: database.DEFAULT_TYPES,
    entries: [], holidays: [], balances: [],
  };
  assert.deepEqual(validateBackup(legacyBackup), legacyBackup);
});

test('older backups retain display names longer than the current limit', () => {
  const legacyBackup = {
    app: 'my-planner', version: 1, exportedAt: '2026-11-24T00:00:00.000Z',
    settings: { ...database.DEFAULT_SETTINGS, displayName: 'A previously saved long display name' },
    dayTypes: database.DEFAULT_TYPES, entries: [], holidays: [], balances: [],
  };
  assert.deepEqual(validateBackup(legacyBackup), legacyBackup);
});

test('category rename trims the name and rejects empty or missing categories', async (t) => {
  const update = t.mock.method(database.db.dayTypes, 'update', async (id) => id === 'missing' ? 0 : 1);
  assert.equal(await repository.renameType('vacation', '  General Leave  '), true);
  assert.deepEqual(update.mock.calls[0].arguments, ['vacation', { name: 'General Leave' }]);
  assert.equal(await repository.renameType('vacation', '   '), false);
  assert.equal(update.mock.callCount(), 1);
  assert.equal(await repository.renameType('missing', 'Leave'), false);
});

test('category creation uses the requested ID without overwriting existing categories', async (t) => {
  const { db, DEFAULT_SETTINGS, DEFAULT_TYPES } = database;
  t.mock.method(db.settings, 'get', async () => DEFAULT_SETTINGS);
  t.mock.method(db.settings, 'put', async () => {});
  t.mock.method(db.dayTypes, 'toArray', async () => DEFAULT_TYPES);
  const add = t.mock.method(db.dayTypes, 'add', async () => {});
  t.mock.method(db, 'transaction', async (...args) => args.at(-1)());
  assert.equal(await repository.createType('New category', '#123456', true, 'paid', 'category-id'), true);
  assert.equal(add.mock.calls[0].arguments[0].id, 'category-id');
});

test('category creation leaves settings unchanged if the ID already exists', async (t) => {
  const { db, DEFAULT_SETTINGS, DEFAULT_TYPES } = database;
  t.mock.method(db.settings, 'get', async () => DEFAULT_SETTINGS);
  const putSettings = t.mock.method(db.settings, 'put', async () => {});
  t.mock.method(db.dayTypes, 'toArray', async () => DEFAULT_TYPES);
  t.mock.method(db.dayTypes, 'add', async () => { throw new Error('Duplicate category ID'); });
  t.mock.method(db, 'transaction', async (...args) => args.at(-1)());
  await assert.rejects(repository.createType('New category', '#123456', true, 'paid', 'vacation'), /Duplicate category ID/);
  assert.equal(putSettings.mock.callCount(), 0);
});

test('onboarding saves the display name and creates the default 30-day allowance', async (t) => {
  const { db, DEFAULT_SETTINGS, DEFAULT_TYPES } = database;
  t.mock.method(db.settings, 'get', async () => DEFAULT_SETTINGS);
  const saveSettings = t.mock.method(db.settings, 'put', async () => {});
  t.mock.method(db.dayTypes, 'toArray', async () => DEFAULT_TYPES);
  t.mock.method(db.balances, 'where', () => ({ equals: () => ({ toArray: async () => [] }) }));
  const saveBalances = t.mock.method(db.balances, 'bulkPut', async () => {});
  await repository.completeOnboarding({ displayName: '  Alex  ', regionCode: 'NONE', workingWeek: [1, 2, 3, 4, 5], planYearStartMonth: 1, year: 2026 });
  assert.equal(saveSettings.mock.calls[0].arguments[0].displayName, 'Alex');
  assert.equal(saveBalances.mock.calls[0].arguments[0].find((balance) => balance.typeId === 'vacation').entitlement, 30);
});

test('onboarding keeps an existing general leave entitlement', async (t) => {
  const { db, DEFAULT_SETTINGS, DEFAULT_TYPES } = database;
  t.mock.method(db.settings, 'get', async () => DEFAULT_SETTINGS);
  t.mock.method(db.settings, 'put', async () => {});
  t.mock.method(db.dayTypes, 'toArray', async () => DEFAULT_TYPES);
  t.mock.method(db.balances, 'where', () => ({ equals: () => ({ toArray: async () => [{ typeId: 'vacation', entitlement: 12 }] }) }));
  const saveBalances = t.mock.method(db.balances, 'bulkPut', async () => {});
  await repository.completeOnboarding({ displayName: '', regionCode: 'NONE', workingWeek: [1, 2, 3, 4, 5], planYearStartMonth: 1, year: 2026 });
  assert.ok(saveBalances.mock.calls[0].arguments[0].every((balance) => balance.typeId !== 'vacation'));
});

for (const app of ['my-planner', 'annual-planner']) {
  for (const mode of ['merge', 'replace']) {
    test(`restores ${app} backups in ${mode} mode`, async (t) => {
      const { db, DEFAULT_SETTINGS, DEFAULT_TYPES } = database;
      const backup = {
        app,
        version: 1,
        exportedAt: '2026-11-24T00:00:00.000Z',
        settings: DEFAULT_SETTINGS,
        dayTypes: DEFAULT_TYPES,
        entries: [entry],
        holidays: [],
        balances: [],
      };
      t.mock.method(db, 'transaction', async (_mode, _tables, action) => action());
      for (const table of [db.entries, db.holidays, db.balances, db.dayTypes]) {
        t.mock.method(table, 'clear', async () => {});
        t.mock.method(table, 'bulkPut', async () => {});
      }
      t.mock.method(db.settings, 'put', async () => {});

      await repository.importBackup(backup, mode);
      assert.deepEqual(db.entries.bulkPut.mock.calls[0].arguments[0], [entry]);
      assert.deepEqual(db.dayTypes.bulkPut.mock.calls[0].arguments[0], DEFAULT_TYPES);
      assert.deepEqual(db.settings.put.mock.calls[0].arguments[0], DEFAULT_SETTINGS);
      for (const table of [db.entries, db.holidays, db.balances, db.dayTypes]) {
        assert.equal(table.clear.mock.callCount(), mode === 'replace' ? 1 : 0);
      }
    });
  }
}

test('rejects unrelated backups before accessing storage with the new product name', async (t) => {
  const transaction = t.mock.method(database.db, 'transaction', async () => {});
  await assert.rejects(
    repository.importBackup({ app: 'another-app' }, 'replace'),
    { message: 'Not a My Planner backup file.' },
  );
  assert.equal(transaction.mock.callCount(), 0);
});

test('calendar exports use the new branding while keeping existing event identity', () => {
  const calendar = buildICS([entry], database.DEFAULT_TYPES, 'My Planner 2026');
  assert.match(calendar, /PRODID:-\/\/My Planner\/\/EN\r\n/);
  assert.match(calendar, /X-WR-CALNAME:My Planner 2026\r\n/);
  assert.match(calendar, /UID:existing-entry@annual-planner\r\n/);
});
