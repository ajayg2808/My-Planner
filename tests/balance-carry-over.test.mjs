import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

let server;
let computeProjectedBalances;
let computeInsights;
let summariseByType;
let buildCalendar;
let planYearRange;
let withRegionHolidayDefaults;
let withRecurringHolidayDefaults;
let repository;
let database;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null },
  });
  ({ computeProjectedBalances } = await server.ssrLoadModule('/src/domain/balance.ts'));
  ({ computeInsights, summariseByType } = await server.ssrLoadModule('/src/domain/insights.ts'));
  ({ buildCalendar, planYearRange } = await server.ssrLoadModule('/src/domain/calendar.ts'));
  ({ withRegionHolidayDefaults, withRecurringHolidayDefaults } = await server.ssrLoadModule('/src/data/holidayProfiles.ts'));
  repository = await server.ssrLoadModule('/src/data/repository.ts');
  database = await server.ssrLoadModule('/src/data/db.ts');
});

after(async () => { await server?.close(); });

const types = [{ id: 'leave', countsAgainstBalance: true }];
const settings = { workingWeek: [1, 2, 3, 4, 5], planYearStartMonth: 1, countTentativeAgainstBalance: true };
const config = (year, entitlement, carryOver = 0, extra = {}) => ({ id: `${year}:leave`, year, typeId: 'leave', entitlement, carryOver, ...extra });
const entry = (date, extra = {}) => ({ typeId: 'leave', start: date, end: date, status: 'confirmed', ...extra });
const project = (year, extra = {}) => {
  const effectiveSettings = { ...settings, ...extra.settings };
  return computeProjectedBalances({
    range: planYearRange(year, effectiveSettings.planYearStartMonth), types,
    entries: extra.entries ?? [], configs: extra.configs ?? [config(2026, 30, 2)],
    calendar: buildCalendar(effectiveSettings, extra.holidays ?? []), settings: effectiveSettings,
    today: extra.today ?? '2026-11-29', startYear: 2026,
    defaultEntitlements: { leave: 30 },
  }).byType[0];
};

test('carries remaining balance through multiple future years', () => {
  const entries = [entry('2026-12-01'), entry('2026-12-02'), entry('2027-01-04')];
  assert.deepEqual([project(2027, { entries }).entitlement, project(2027, { entries }).carryOver], [30, 30]);
  assert.deepEqual([project(2028, { entries }).entitlement, project(2028, { entries }).carryOver], [30, 59]);
});

test('does not carry a negative balance', () => {
  const result = project(2027, { configs: [config(2026, 1)], entries: [entry('2026-12-01'), entry('2026-12-02')] });
  assert.equal(result.carryOver, 0);
  assert.equal(result.entitlement, 1);
});

test('uses tentative settings, half days and holidays when computing remaining leave', () => {
  const entries = [entry('2026-12-01', { status: 'tentative' }), entry('2026-12-02', { halfDayStart: true }), entry('2026-12-03')];
  const holidays = [{ id: 'holiday', date: '2026-12-03', source: 'custom', regionCode: '', hidden: false }];
  assert.equal(project(2027, { entries, holidays }).carryOver, 30.5);
  assert.equal(project(2027, { entries, holidays, settings: { countTentativeAgainstBalance: false } }).carryOver, 31.5);
});

test('monthly insights distribute allowance deductions across the months of a fiscal year', () => {
  const range = planYearRange(2026, 4);
  const entries = [
    entry('2026-12-30', { end: '2027-01-05', halfDayStart: true, halfDayEnd: true }),
    entry('2026-12-21', { typeId: 'wfa' }),
    entry('2027-01-01', { typeId: 'festival' }),
    entry('2027-01-06', { status: 'tentative' }),
  ];
  const calendar = buildCalendar(settings, [
    { date: '2026-12-31', source: 'custom' },
    { date: '2027-01-01', source: 'region', optional: true, selected: true },
  ]);
  const input = {
    range, calendar, entries, today: '2027-01-04', startYear: 2026, configs: [config(2026, 20)],
    types: [...types, { id: 'wfa', countsAgainstBalance: false }, { id: 'festival', festivalOnly: true, countsAgainstBalance: true }],
  };
  for (const [countTentativeAgainstBalance, january] of [[false, 2.5], [true, 3.5]]) {
    const balances = computeProjectedBalances({ ...input, settings: { ...settings, planYearStartMonth: 4, countTentativeAgainstBalance } });
    const { byMonth } = computeInsights({ ...input, deductionsByMonth: balances.deductionsByMonth });
    assert.deepEqual(byMonth.filter(({ days }) => days > 0), [
      { month: '2026-12-01', label: 'Dec', days: 0.5 },
      { month: '2027-01-01', label: 'Jan', days: january },
    ]);
    assert.equal(byMonth.reduce((sum, month) => sum + month.days, 0), balances.totalEntitlement - balances.totalRemaining);
  }
});

test('type breakdown clips days to the selected month but counts a spanning entry once per period', () => {
  const entries = [
    entry('2026-12-30', { end: '2027-01-05', halfDayStart: true, halfDayEnd: true }),
    entry('2027-01-06', { typeId: 'wfa' }),
  ];
  const calendar = buildCalendar(settings, [{ date: '2027-01-01', source: 'custom' }]);
  const breakdown = (start, end) => summariseByType(entries, calendar, { start, end }, types);
  assert.deepEqual(breakdown('2026-12-01', '2026-12-31'), [{ typeId: 'leave', days: 1.5, entries: 1 }]);
  assert.deepEqual(breakdown('2027-01-01', '2027-01-31'), [
    { typeId: 'leave', days: 1.5, entries: 1 }, { typeId: 'wfa', days: 1, entries: 1 },
  ]);
  assert.deepEqual(breakdown('2026-04-01', '2027-03-31'), [
    { typeId: 'leave', days: 3, entries: 1 }, { typeId: 'wfa', days: 1, entries: 1 },
  ]);
  assert.deepEqual(breakdown('2027-02-01', '2027-02-28'), []);
});

test('Insights counts selected festival leave once per eligible date in the year, month and quarter', () => {
  const festival = { id: 'regional-festival', festivalOnly: true, countsAgainstBalance: true };
  const dayTypes = [...types, festival];
  const dates = ['2026-03-30', '2026-03-31', '2026-04-01', '2026-04-02', '2026-04-03'];
  const holidays = dates.map(date => ({ date, optional: true, selected: true }));
  const calendar = buildCalendar(settings, [...holidays,
    { date: '2026-04-04', optional: true, selected: true }, // Saturday
    { date: '2026-04-06', optional: true, selected: false },
    { date: '2026-04-07', optional: true, selected: true, hidden: true },
  ]);
  const entries = dates.map(date => entry(date, { typeId: festival.id }));
  entries.push(entry(dates[0])); // Ordinary leave on a selected festival still consumes no days.
  const insights = computeInsights({
    range: planYearRange(2026, 1), calendar, types: dayTypes, entries, today: dates[0], deductionsByMonth: new Map(),
  });
  assert.deepEqual(insights.byType, [
    { typeId: festival.id, days: 5, entries: 5 }, { typeId: 'leave', days: 0, entries: 1 },
  ]);
  assert.equal(insights.totalDaysOff, 5);
  assert.deepEqual(insights.byQuarter.map(bucket => bucket.days), [2, 3, 0, 0]);
  assert.deepEqual(summariseByType(entries, calendar, { start: '2026-04-01', end: '2026-04-30' }, dayTypes),
    [{ typeId: festival.id, days: 3, entries: 3 }]);
});

test('recalculates old future defaults and propagates explicit future entitlement edits', () => {
  const legacyConfigs = [config(2026, 30), config(2027, 12, 99)];
  assert.equal(project(2027, { configs: legacyConfigs }).entitlement, 30);
  const configs = [config(2026, 30), config(2027, 12, 99, { entitlementOverride: true })];
  assert.equal(project(2027, { configs }).entitlement, 12);
  const result = project(2028, { configs });
  assert.equal(result.entitlement, 12);
  assert.equal(result.carryOver, 42);
});

test('keeps past-year entitlement and entries independent from later entitlement changes', () => {
  const configs = [config(2025, 12), config(2026, 30)];
  const entries = [entry('2025-12-01')];
  const previous = project(2025, { configs, entries });
  const current = project(2026, { configs, entries });
  assert.equal(previous.entitlement, 12);
  assert.equal(previous.remaining, 11);
  assert.equal(current.entitlement, 30);
});

test('uses plan years rather than calendar years', () => {
  const result = project(2027, { settings: { planYearStartMonth: 4 }, entries: [entry('2027-03-01')] });
  assert.equal(result.carryOver, 31);
});

test('generates intermediate regional holidays while preserving hidden overrides', () => {
  const holidays = withRegionHolidayDefaults('DE', 2027, 2027, []);
  const goodFriday = holidays.find((holiday) => holiday.name.startsWith('Good Friday'));
  const result = project(2028, { entries: [entry(goodFriday.date)], holidays });
  assert.equal(result.carryOver, 62);
  const hidden = { ...goodFriday, hidden: true };
  const withHidden = withRegionHolidayDefaults('DE', 2027, 2027, [hidden]);
  assert.equal(withHidden.filter((holiday) => holiday.id === hidden.id).length, 1);
  assert.equal(project(2028, { entries: [entry(goodFriday.date)], holidays: withHidden }).carryOver, 61);
});

test('recurring holidays project into future years without duplicates or invalid leap days', () => {
  const rule = { id: 'festival', name: 'Festival', regionCode: 'DE', monthDay: '02-29', optional: true, startYear: 2027, excludedYears: [2032] };
  const generated = withRecurringHolidayDefaults('DE', 2026, 2036, [], [rule]);
  assert.deepEqual(generated.map((holiday) => holiday.date), ['2028-02-29', '2036-02-29']);
  assert.ok(generated.every((holiday) => !holiday.selected && holiday.optional));
  const edited = { ...generated[0], date: '2028-03-01', name: 'Changed' };
  assert.deepEqual(withRecurringHolidayDefaults('DE', 2028, 2028, [edited], [rule]), [edited]);
  const linked = { ...edited, id: 'existing-copy' };
  assert.deepEqual(withRecurringHolidayDefaults('DE', 2028, 2028, [linked], [rule]), [linked]);
  assert.equal(withRecurringHolidayDefaults('US', 2028, 2028, [], [rule]).length, 0);
  assert.equal(withRecurringHolidayDefaults('US', 2028, 2028, [], [{ ...rule, regionCode: '' }]).length, 1);
  assert.equal(withRecurringHolidayDefaults('DE', 2028, 2028, [{ id: 'existing', date: '2028-02-29', name: 'Festival', regionCode: 'DE' }], [rule]).length, 1);
});

test('recurring company holidays are included in future balance projections', () => {
  const rule = { id: 'company', name: 'Company day', regionCode: 'DE', monthDay: '12-01', optional: false, startYear: 2027, excludedYears: [] };
  const holidays = withRecurringHolidayDefaults('DE', 2026, 2028, [], [rule]);
  assert.equal(project(2028, { entries: [entry('2027-12-01')], holidays }).carryOver, 62);
});

test('selected regional and custom festivals consume balance once and affect carry-over', () => {
  const festivalType = { id: 'festival', festivalOnly: true, countsAgainstBalance: true };
  const festivalConfig = { id: '2026:festival', year: 2026, typeId: 'festival', entitlement: 5, carryOver: 0 };
  const holiday = (date, extra = {}) => ({ id: date, date, source: 'region', optional: true, selected: true, hidden: false, ...extra });
  const holidays = [
    holiday('2026-11-27'),
    holiday('2026-12-01'),
    holiday('2026-12-02', { source: 'custom' }),
    holiday('2026-12-03', { selected: false }),
    holiday('2026-12-04', { hidden: true }),
    holiday('2026-12-05'),
    holiday('2027-01-04'),
  ];
  const input = {
    types: [festivalType], entries: [{ ...entry('2026-12-01'), typeId: 'festival' }],
    configs: [festivalConfig], calendar: buildCalendar(settings, holidays), settings,
    today: '2026-11-29', startYear: 2026,
  };
  const current = computeProjectedBalances({ ...input, range: planYearRange(2026, 1) }).byType[0];
  assert.deepEqual([current.taken, current.planned, current.remaining], [1, 2, 2]);
  const next = computeProjectedBalances({ ...input, range: planYearRange(2027, 1) }).byType[0];
  assert.deepEqual([next.carryOver, next.planned, next.remaining], [2, 1, 6]);
});

test('selected regional festivals preserve legacy past-year entitlement', () => {
  const festivalType = { id: 'festival', festivalOnly: true, countsAgainstBalance: true };
  const configs = [
    { id: '2025:festival', year: 2025, typeId: 'festival', entitlement: 5, carryOver: 0 },
    { id: '2026:festival', year: 2026, typeId: 'festival', entitlement: 2, carryOver: 0 },
  ];
  const holiday = { id: 'regional', date: '2025-12-01', source: 'region', optional: true, selected: true, hidden: false };
  const input = {
    range: planYearRange(2025, 1), types: [festivalType], entries: [], configs,
    calendar: buildCalendar(settings, [holiday]), settings, today: '2026-11-29', startYear: 2026,
    defaultEntitlements: { festival: 5 },
  };
  const result = computeProjectedBalances(input).byType[0];
  assert.deepEqual([result.entitlement, result.taken, result.remaining], [5, 1, 4]);
  const unselected = computeProjectedBalances({ ...input, calendar: buildCalendar(settings, [{ ...holiday, selected: false }]) }).byType[0];
  assert.equal(unselected.entitlement, 0);
});

test('refreshing a region preserves edited dates, names and types across calendar years', async (context) => {
  const { db } = database;
  const edited = { id: 'region:DE:2026-12-25', date: '2027-01-02', name: 'Moved holiday', source: 'region', regionCode: 'DE', hidden: false, optional: true, selected: true, edited: true };
  context.mock.method(db.holidays, 'where', () => ({ equals: () => ({ toArray: async () => [edited] }) }));
  const put = context.mock.method(db.holidays, 'bulkPut', async () => {});
  const remove = context.mock.method(db.holidays, 'bulkDelete', async () => {});
  await repository.ensureRegionHolidays('DE', [2026]);
  assert.deepEqual(put.mock.calls[0].arguments[0].find((holiday) => holiday.id === edited.id), edited);
  assert.equal(remove.mock.callCount(), 0);
  assert.equal(withRegionHolidayDefaults('DE', 2026, 2026, [edited]).filter((holiday) => holiday.id === edited.id).length, 1);
});

test('saving an entitlement records an explicit override and keeps existing metadata', async (context) => {
  const { db } = database;
  context.mock.method(db.balances, 'get', async () => config(2027, 30, 7));
  const put = context.mock.method(db.balances, 'put', async () => {});
  await repository.setBalance(2027, 'leave', { entitlement: 25 });
  assert.deepEqual(put.mock.calls[0].arguments[0], config(2027, 25, 7, { entitlementOverride: true }));
});

test('new past-year balances start at zero without replacing existing values', async (context) => {
  const { db, DEFAULT_SETTINGS, DEFAULT_TYPES } = database;
  const currentYear = new Date().getFullYear();
  context.mock.method(db.settings, 'get', async () => ({ ...DEFAULT_SETTINGS, planYearStartMonth: 1 }));
  context.mock.method(db.dayTypes, 'toArray', async () => DEFAULT_TYPES);
  context.mock.method(db.balances, 'where', () => ({ equals: () => ({ toArray: async () => [{ id: `${currentYear - 1}:vacation`, year: currentYear - 1, typeId: 'vacation', entitlement: 12, carryOver: 3 }] }) }));
  const put = context.mock.method(db.balances, 'bulkPut', async () => {});
  await repository.ensureBalanceDefaults(currentYear - 1);
  const rows = put.mock.calls[0].arguments[0];
  assert.ok(rows.every((balance) => balance.entitlement === 0 && balance.carryOver === 0));
  assert.ok(rows.every((balance) => balance.typeId !== 'vacation'));
});

test('a missing past-year general leave balance defaults to zero', async (context) => {
  const { db, DEFAULT_SETTINGS, DEFAULT_TYPES } = database;
  context.mock.method(db.settings, 'get', async () => ({ ...DEFAULT_SETTINGS, planYearStartMonth: 1 }));
  context.mock.method(db.dayTypes, 'toArray', async () => DEFAULT_TYPES);
  context.mock.method(db.balances, 'where', () => ({ equals: () => ({ toArray: async () => [] }) }));
  const put = context.mock.method(db.balances, 'bulkPut', async () => {});
  await repository.ensureBalanceDefaults(new Date().getFullYear() - 1);
  assert.equal(put.mock.calls[0].arguments[0].find((balance) => balance.typeId === 'vacation').entitlement, 0);
});

test('new current-year balances keep their normal defaults', async (context) => {
  const { db, DEFAULT_SETTINGS, DEFAULT_TYPES } = database;
  const currentYear = new Date().getFullYear();
  context.mock.method(db.settings, 'get', async () => ({ ...DEFAULT_SETTINGS, planYearStartMonth: 1 }));
  context.mock.method(db.dayTypes, 'toArray', async () => DEFAULT_TYPES);
  context.mock.method(db.balances, 'where', () => ({ equals: () => ({ toArray: async () => [] }) }));
  const put = context.mock.method(db.balances, 'bulkPut', async () => {});
  await repository.ensureBalanceDefaults(currentYear);
  assert.equal(put.mock.calls[0].arguments[0].find((balance) => balance.typeId === 'vacation').entitlement, 30);
});

test('treats an unused legacy default in a past year as zero when the current entitlement differs', () => {
  const configs = [config(2025, 30), config(2026, 12)];
  assert.equal(project(2025, { configs }).entitlement, 0);
  assert.equal(configs[0].entitlement, 30);
  assert.equal(project(2026, { configs }).entitlement, 12);
  assert.equal(project(2027, { configs }).carryOver, 12);
});

test('preserves past entitlements when there are entries or an explicit edit', () => {
  const configs = [config(2025, 30), config(2026, 12)];
  assert.equal(project(2025, { configs, entries: [entry('2025-12-01')] }).entitlement, 30);
  assert.equal(project(2025, { configs: [config(2025, 30, 0, { entitlementOverride: true }), config(2026, 12)] }).entitlement, 30);
  assert.equal(project(2025, { configs: [config(2025, 30, 2), config(2026, 12)] }).entitlement, 30);
  assert.equal(project(2025, { configs: [config(2025, 24), config(2026, 12)] }).entitlement, 24);
  assert.equal(project(2025, { configs: [config(2025, 30), config(2026, 30)] }).entitlement, 30);
});

test('compares legacy defaults against the projected current-year entitlement', () => {
  const configs = [config(2025, 30), config(2026, 30), config(2027, 12, 0, { entitlementOverride: true })];
  assert.equal(project(2025, { configs, today: '2027-06-01' }).entitlement, 0);
});