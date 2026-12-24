import assert from 'node:assert/strict';
import test from 'node:test';
import { atTime, clock, dayKey, excludeDates, weeks, weighInTimes } from '../src/lib/calendar.ts';

process.env.TZ = 'America/New_York';
test('12 and 24 hour times, invalid inputs and missing DST hour', () => {
  const day = new Date(2026, 2, 8);
  assert.equal(clock(atTime(day, '00:00')), '12:00 AM');
  assert.equal(atTime(day, '12:00 PM').getHours(), 12);
  assert.equal(clock(atTime(day, '16:30')), '4:30 PM');
  for (const value of ['02:30', '24:00', '11:60', '13:00 PM', '']) {
    assert.equal(atTime(day, value), null);
  }
});

test('practice repeats at local time through DST and month change', () => {
  const dates = weeks(new Date(2026, 1, 28), 3);
  assert.deepEqual(dates.map(dayKey), ['2026-2-28','2026-3-7','2026-3-14']);
  assert.deepEqual(dates.map(d => atTime(d, '4:00 pm').getUTCHours()), [21,21,20]);
});

test('weigh-ins follow practice and precede either tournament', () => {
  const times = { starts_at: '2026-05-10T12:00:00Z', ends_at: '2026-05-10T14:00:00Z' };
  const after = weighInTimes({ ...times, kind: 'practice' });
  assert.equal(+after.start, Date.parse(times.ends_at));
  for (const kind of ['individual','team']) {
    const before = weighInTimes({ ...times, kind });
    assert.equal(+before.end, Date.parse(times.starts_at));
    assert.equal(before.end - before.start, 1800000);
  }
});

test('weekday preset, no Wednesdays and a single skipped Friday', () => {
  const monday = new Date(2026, 11, 21);
  assert.equal(weeks(monday, 2, [1,2,3,4,5]).length, 10);
  const dates = weeks(monday, 2, [1,2,4,5]);
  assert.deepEqual(excludeDates(dates, new Set(['2026-12-25'])).map(dayKey),
    ['2026-12-21','2026-12-22','2026-12-24','2026-12-28','2026-12-29','2026-12-31','2027-1-1']);
  assert.deepEqual(weeks(monday, 2).map(dayKey), ['2026-12-21','2026-12-28']);
});

test('partial weeks never schedule before the start and invalid rules are empty', () => {
  const thursday = new Date(2026, 11, 24);
  assert.deepEqual(weeks(thursday, 1, [1,4]).map(dayKey), ['2026-12-24','2026-12-28']);
  assert.equal(weeks(thursday, 2, []).length, 0);
  for (const count of [0, -1, 1.5, 53]) assert.equal(weeks(thursday, count).length, 0);
});
