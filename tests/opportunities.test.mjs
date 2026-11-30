import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

let server;
let findOpportunities;
let opportunityLeaveRanges;
let bridgeDates;
let buildCalendar;
let formatDayMonth;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null },
  });
  ({ findOpportunities, opportunityLeaveRanges, bridgeDates } = await server.ssrLoadModule('/src/domain/opportunities.ts'));
  ({ buildCalendar } = await server.ssrLoadModule('/src/domain/calendar.ts'));
  ({ formatDayMonth } = await server.ssrLoadModule('/src/domain/date.ts'));
});

after(async () => { await server?.close(); });

test('formats opportunity dates as two-digit day and abbreviated month', () => {
  assert.equal(formatDayMonth('2026-01-01'), '01-Jan');
  assert.equal(formatDayMonth('2026-12-25'), '25-Dec');
  assert.equal(formatDayMonth('2028-02-29'), '29-Feb');
});

function holiday(date, extra = {}) {
  return { id: date, date, name: date, source: 'custom', regionCode: '', hidden: false, ...extra };
}

const defaultTypes = [
  { id: 'vacation' }, { id: 'earned-leave' }, { id: 'earned-leave-lapsable' },
  { id: 'festival-holiday', festivalOnly: true },
];

function suggestions(holidays, entries = [], types = defaultTypes, bookingTypeId = 'vacation', workingWeek = [0, 1, 2, 3, 4, 5, 6]) {
  const calendar = buildCalendar({ workingWeek }, holidays);
  return findOpportunities({
    range: { year: 2026, start: '2026-01-05', end: '2026-01-09', label: '2026' },
    calendar,
    bookedDates: new Set(entries.map((entry) => entry.start)),
    entries,
    types,
    bookingTypeId,
    maxLeaveDays: 2,
    limit: 100,
  });
}

test('requires more mandatory holidays than general or earned leave', () => {
  assert.equal(suggestions([holiday('2026-01-05')]).length, 0);
  assert.ok(suggestions([holiday('2026-01-05'), holiday('2026-01-06'), holiday('2026-01-07')])
    .some((item) => item.leaveDates.join() === '2026-01-08'));
});

test('allows an equal number of mandatory holidays and total leave only with a festival', () => {
  const holidays = [holiday('2026-01-05'), holiday('2026-01-06'),
    holiday('2026-01-08', { optional: true, selected: true })];
  assert.ok(suggestions(holidays).some((item) => item.leaveDates.join() === '2026-01-07'));
  assert.ok(!suggestions(holidays).some((item) => item.leaveDates.join() === '2026-01-07,2026-01-09'));
  assert.equal(suggestions([holiday('2026-01-05'), holiday('2026-01-08', { optional: true, selected: true })]).length, 0);
});

test('counts existing general and earned leave in the entire break', () => {
  const holidays = [holiday('2026-01-05'), holiday('2026-01-06')];
  for (const typeId of ['vacation', 'earned-leave', 'earned-leave-lapsable']) {
    const entry = { typeId, start: '2026-01-07', end: '2026-01-07' };
    assert.ok(!suggestions(holidays, [entry])
      .some((item) => item.leaveDates.join() === '2026-01-08'));
  }
  assert.ok(suggestions(holidays, [{ typeId: 'vacation', start: '2026-01-07', end: '2026-01-07', halfDayStart: true }])
    .some((item) => item.leaveDates.join() === '2026-01-08'));
});

test('offers unselected festivals as festival leave and ignores hidden holidays', () => {
  const holidays = [holiday('2026-01-05'), holiday('2026-01-06'),
    holiday('2026-01-08', { optional: true, selected: false })];
  const item = suggestions(holidays).find((candidate) => candidate.leaveDates.join() === '2026-01-07,2026-01-08');
  assert.deepEqual(item?.festivalHolidays, [{ id: '2026-01-08', date: '2026-01-08' }]);
  assert.equal(suggestions([holiday('2026-01-05', { hidden: true })]).length, 0);
});

test('configurable custom types control booked and proposed leave', () => {
  const holidays = [holiday('2026-01-05'), holiday('2026-01-06')];
  const types = [
    { id: 'strict-custom', bridgeRule: 'strict' },
    { id: 'flex-custom', bridgeRule: 'flexible' },
    { id: 'ignored-custom', bridgeRule: 'ignore' },
  ];
  const entry = { typeId: 'flex-custom', start: '2026-01-07', end: '2026-01-07' };
  assert.ok(suggestions(holidays, [entry], types, 'strict-custom')
    .some((item) => item.leaveDates.join() === '2026-01-08'));
  assert.ok(!suggestions(holidays, [entry], types, 'strict-custom')
    .some((item) => item.leaveDates.join() === '2026-01-08,2026-01-09'));
  assert.ok(suggestions(holidays, [], types, 'flex-custom')
    .some((item) => item.leaveDates.join() === '2026-01-07,2026-01-08'));
  assert.ok(!suggestions(holidays, [], types, 'strict-custom')
    .some((item) => item.leaveDates.join() === '2026-01-07,2026-01-08'));
  assert.ok(suggestions([holiday('2026-01-05'), holiday('2026-01-06'), holiday('2026-01-07')], [], types, 'ignored-custom')
    .some((item) => item.leaveDates.join() === '2026-01-08'));
  assert.deepEqual(suggestions(holidays, [], types, 'deleted-type'), []);
  assert.deepEqual(suggestions(holidays, [], defaultTypes, 'festival-holiday'), []);
});

test('festival category follows its configured rule without double-counting its entry', () => {
  const holidays = [holiday('2026-01-05'), holiday('2026-01-06'),
    holiday('2026-01-08', { optional: true, selected: true })];
  const festival = { typeId: 'festival-holiday', start: '2026-01-08', end: '2026-01-08' };
  assert.ok(suggestions(holidays, [festival]).some((item) => item.leaveDates.join() === '2026-01-07'));
  const strictFestival = defaultTypes.map((type) => type.festivalOnly ? { ...type, bridgeRule: 'strict' } : type);
  assert.ok(!suggestions(holidays, [festival], strictFestival).some((item) => item.leaveDates.join() === '2026-01-07'));
});

test('accepted suggestions do not book across already occupied dates', () => {
  assert.deepEqual(opportunityLeaveRanges(['2026-01-05', '2026-01-06', '2026-01-08']), [
    { start: '2026-01-05', end: '2026-01-06' },
    { start: '2026-01-08', end: '2026-01-08' },
  ]);
});

test('suggests Christmas festival with strict leave and counts weekend days once', () => {
  const holidays = [holiday('2026-12-25', { optional: true, selected: false }),
    holiday('2026-12-26')];
  const calendar = buildCalendar({ workingWeek: [1, 2, 3, 4, 5] }, holidays);
  const items = findOpportunities({
    range: { year: 2026, start: '2026-01-01', end: '2026-12-31', label: '2026' },
    calendar, bookedDates: new Set(), entries: [], types: defaultTypes,
    bookingTypeId: 'vacation', maxLeaveDays: 4, from: '2026-11-27', limit: 60,
  });
  const christmas = items.find((item) => item.leaveDates.join() === '2026-12-24,2026-12-25');
  assert.equal(christmas?.breakStart, '2026-12-24');
  assert.equal(christmas?.breakEnd, '2026-12-27');
  assert.deepEqual(christmas?.festivalHolidays, [{ id: '2026-12-25', date: '2026-12-25' }]);
  assert.equal(christmas?.isBridge, true);
  assert.deepEqual([...bridgeDates([christmas])], ['2026-12-24']);
  const festivalOnly = items.find((item) => item.leaveDates.join() === '2026-12-25');
  assert.equal(festivalOnly, undefined);
  assert.ok(items.slice(0, 25).includes(christmas), 'Christmas suggestion must be visible in the list');
  assert.ok(!items.some((item) => item.leaveDates.join() === '2026-12-23,2026-12-24,2026-12-25'));
});

test('bridge markers include later opportunities when the full year is requested', () => {
  const holidays = [holiday('2026-12-25', { optional: true, selected: false })];
  for (let date = new Date('2026-01-05T00:00:00Z'); date.getUTCFullYear() === 2026; date.setUTCDate(date.getUTCDate() + 7)) {
    holidays.push(holiday(date.toISOString().slice(0, 10)));
  }
  const calendar = buildCalendar({ workingWeek: [1, 2, 3, 4, 5] }, holidays);
  const items = findOpportunities({
    range: { year: 2026, start: '2026-01-01', end: '2026-12-31', label: '2026' },
    calendar, bookedDates: new Set(), entries: [], types: defaultTypes,
    bookingTypeId: 'vacation', maxLeaveDays: 4, limit: Infinity,
  });
  assert.ok(items.length > 60);
  assert.ok(bridgeDates(items).has('2026-12-24'));
  for (const item of items) {
    for (const festival of item.festivalHolidays) {
      assert.equal(calendar.holidays.get(festival.date)?.optional, true);
    }
  }
});

test('partial week-offs make only the selected weeks of the month non-working', () => {
  const calendar = buildCalendar({
    workingWeek: [1, 2, 3, 4, 5],
    weekOffRules: [{ weekday: 6, weeks: [2, 4] }, { weekday: 1, weeks: [1] }],
  }, []);
  // August 2026 has five Saturdays: 1, 8, 15, 22 and 29.
  for (const day of ['2026-08-08', '2026-08-22', '2026-08-02']) assert.equal(calendar.isWorkingDay(day), false, day);
  for (const day of ['2026-08-01', '2026-08-15', '2026-08-29', '2026-08-03']) assert.equal(calendar.isWorkingDay(day), true, day);
});

test('requires a holiday or festival and at least four days off', () => {
  const calendar = buildCalendar({ workingWeek: [1, 2, 3, 4, 5] }, []);
  const items = findOpportunities({
    range: { year: 2026, start: '2026-01-01', end: '2026-12-31', label: '2026' },
    calendar, bookedDates: new Set(), entries: [], types: defaultTypes,
    bookingTypeId: 'vacation', maxLeaveDays: 4, from: '2026-11-29', limit: Infinity,
  });
  assert.deepEqual(items, []);
});

test('finds the Christmas bridge without including later booked leave', () => {
  const holidays = [holiday('2026-12-25', { optional: true, selected: false })];
  const calendar = buildCalendar({ workingWeek: [1, 2, 3, 4, 5] }, holidays);
  const entries = [{ typeId: 'vacation', start: '2026-12-28', end: '2026-12-31' }];
  const bookedDates = new Set(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  const items = findOpportunities({
    range: { year: 2026, start: '2026-01-01', end: '2026-12-31', label: '2026' },
    calendar, bookedDates, entries, types: defaultTypes,
    bookingTypeId: 'vacation', maxLeaveDays: 4, from: '2026-11-29', limit: Infinity,
  });
  const christmas = items.find((item) => item.leaveDates.join() === '2026-12-24,2026-12-25');
  assert.equal(christmas?.breakStart, '2026-12-24');
  assert.equal(christmas?.breakEnd, '2026-12-27');
  assert.equal(christmas?.totalDays, 4);
  assert.ok(items.every((item) => item.totalDays >= 4));
});