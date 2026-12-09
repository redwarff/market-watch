import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSessionChart, type SessionRow } from '../lib/sessions';

function row(chart: ReturnType<typeof buildSessionChart>, id: string): SessionRow {
  const found = chart.rows.find((item) => item.id === id);
  assert.ok(found, id);
  return found;
}

test('a winter weekday matches Czech and EET session clocks', () => {
  const chart = buildSessionChart(new Date('2026-12-09T12:00:00Z'));
  assert.equal(chart.live, true);
  assert.equal(chart.mismatch, false);
  assert.equal(chart.dateLabel, 'Wednesday 9 Dec');

  assert.deepEqual(row(chart, 'tokyo').spans, [{ start: 60, end: 600 }]);
  assert.equal(row(chart, 'tokyo').czech, '01:00–10:00');
  assert.equal(row(chart, 'tokyo').eet, '02:00–11:00');

  assert.equal(row(chart, 'london').czech, '09:00–18:00');
  assert.equal(row(chart, 'london').eet, '10:00–19:00');

  assert.equal(row(chart, 'newyork').czech, '14:00–23:00');
  assert.equal(row(chart, 'newyork').eet, '15:00–00:00');

  assert.deepEqual(row(chart, 'overlap').spans, [{ start: 840, end: 1080 }]);
  assert.equal(row(chart, 'overlap').czech, '14:00–18:00');
  assert.equal(row(chart, 'overlap').eet, '15:00–19:00');

  assert.deepEqual(row(chart, 'open').spans, [{ start: 0, end: 1380 }]);
  assert.equal(row(chart, 'open').czech, '00:00–23:00');
  assert.equal(row(chart, 'open').eet, '01:00–00:00');

  assert.equal(row(chart, 'pre').czech, '10:00–15:30');
  assert.equal(row(chart, 'pre').eet, '11:00–16:30');
  assert.equal(row(chart, 'regular').czech, '15:30–22:00');
  assert.equal(row(chart, 'regular').eet, '16:30–23:00');
  assert.deepEqual(row(chart, 'after').spans, [
    { start: 0, end: 120 },
    { start: 1320, end: 1440 },
  ]);
  assert.equal(row(chart, 'after').czech, '22:00–02:00');
  assert.equal(row(chart, 'after').eet, '23:00–03:00');

  assert.equal(row(chart, 'futures').czech, '00:00–23:00');
  assert.equal(row(chart, 'cash').czech, '15:30–22:00');
  assert.equal(row(chart, 'cash').eet, '16:30–23:00');

  assert.deepEqual(
    chart.marks.map((mark) => [mark.id, mark.czech, mark.eet]),
    [
      ['lbma-am', '11:30', '12:30'],
      ['us-data', '14:30', '15:30'],
      ['cash-open', '15:30', '16:30'],
      ['lbma-pm', '16:00', '17:00'],
      ['comex', '19:30', '20:30'],
    ],
  );
});

test('summer keeps London and New York on the same Czech clocks and moves Tokyo later', () => {
  const chart = buildSessionChart(new Date('2026-07-08T12:00:00Z'));
  assert.equal(chart.mismatch, false);
  assert.equal(row(chart, 'tokyo').czech, '02:00–11:00');
  assert.equal(row(chart, 'tokyo').eet, '03:00–12:00');
  assert.equal(row(chart, 'london').czech, '09:00–18:00');
  assert.equal(row(chart, 'newyork').czech, '14:00–23:00');
  assert.equal(row(chart, 'overlap').czech, '14:00–18:00');
  assert.equal(row(chart, 'regular').czech, '15:30–22:00');
  assert.equal(row(chart, 'open').czech, '00:00–23:00');
  assert.equal(row(chart, 'after').czech, '22:00–02:00');
});

test('the March daylight-saving gap moves New York one hour earlier', () => {
  const chart = buildSessionChart(new Date('2026-03-18T12:00:00Z'));
  assert.equal(chart.mismatch, true);
  assert.equal(row(chart, 'tokyo').czech, '01:00–10:00');
  assert.equal(row(chart, 'london').czech, '09:00–18:00');
  assert.equal(row(chart, 'newyork').czech, '13:00–22:00');
  assert.equal(row(chart, 'overlap').czech, '13:00–18:00');
  assert.equal(row(chart, 'regular').czech, '14:30–21:00');
  assert.equal(row(chart, 'pre').czech, '09:00–14:30');
  assert.equal(row(chart, 'after').czech, '21:00–01:00');
  assert.deepEqual(row(chart, 'open').spans, [
    { start: 0, end: 1320 },
    { start: 1380, end: 1440 },
  ]);
});

test('late October has the same one-hour New York shift', () => {
  const chart = buildSessionChart(new Date('2026-10-28T12:00:00Z'));
  assert.equal(chart.mismatch, true);
  assert.equal(row(chart, 'regular').czech, '14:30–21:00');
  assert.equal(row(chart, 'regular').eet, '15:30–22:00');
});

test('Monday has no leftover after-hours from Sunday, and the gold week is already open', () => {
  const chart = buildSessionChart(new Date('2026-12-07T12:00:00Z'));
  assert.deepEqual(row(chart, 'after').spans, [{ start: 1320, end: 1440 }]);
  assert.equal(row(chart, 'after').czech, '22:00–02:00');
  assert.deepEqual(row(chart, 'open').spans, [{ start: 0, end: 1380 }]);
  assert.equal(row(chart, 'futures').czech, '00:00–23:00');
});

test('a weekend chart shows the next Monday without a now marker', () => {
  const chart = buildSessionChart(new Date('2026-12-12T12:00:00Z'));
  assert.equal(chart.live, false);
  assert.equal(chart.nowMinutes, null);
  assert.equal(chart.dateLabel, 'Monday 14 Dec');
  assert.equal(chart.rows.some((item) => item.active), false);
});

test('midday in Prague is London, pre-market, and the overnight markets', () => {
  const chart = buildSessionChart(new Date('2026-12-09T12:00:00Z'));
  const active = chart.rows.filter((item) => item.active).map((item) => item.id);
  assert.deepEqual(active, ['london', 'open', 'pre', 'futures']);
});
