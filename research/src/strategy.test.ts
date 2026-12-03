import assert from 'node:assert/strict';
import test from 'node:test';
import { dipFlags, holdBook, runBook } from './strategy.ts';
import type { Bar } from './types.ts';

test('a target fills at +3% and a stop fills at -15%', () => {
  const target = bars([
    [100, 100, 100, 100],
    [100, 104, 100, 101],
  ]);
  const up = runBook(target, [true, false], 0, 1, 0.03, 0.15);
  assert.equal(up.trades[0].reason, 'target');
  assert.equal(up.trades[0].exitPrice, 103);
  assert.ok(Math.abs(up.totalReturn - 0.03) < 1e-12);

  const stopped = bars([
    [100, 100, 100, 100],
    [100, 100, 80, 90],
  ]);
  const down = runBook(stopped, [true, false], 0, 1, 0.03, 0.15);
  assert.equal(down.trades[0].reason, 'stop');
  assert.equal(down.trades[0].exitPrice, 85);
});

test('a gap through the stop fills at the open, and a bar that spans both levels takes the stop', () => {
  const gapped = bars([
    [100, 100, 100, 100],
    [80, 82, 79, 81],
  ]);
  const gap = runBook(gapped, [true, false], 0, 1, 0.03, 0.15);
  assert.equal(gap.trades[0].reason, 'gap-stop');
  assert.equal(gap.trades[0].exitPrice, 80);

  const spanned = bars([
    [100, 100, 100, 100],
    [100, 110, 80, 100],
  ]);
  const tie = runBook(spanned, [true, false], 0, 1, 0.03, 0.15);
  assert.equal(tie.trades[0].reason, 'tie-stop');
  assert.equal(tie.trades[0].exitPrice, 85);
});

test('a dip day is skipped, and the next close outside the dip can buy', () => {
  const series = bars([
    [100, 100, 100, 100],
    [90, 90, 90, 90],
    [92, 95, 92, 93],
    [93, 96, 93, 94],
  ]);
  const flags = dipFlags(series, 2, 0.05);
  assert.equal(flags[1].dipping, true);
  assert.equal(flags[2].dipping, false);
  const mayEnter = flags.map((flag) => flag.ready && !flag.dipping);
  const book = runBook(series, mayEnter, 0, 3, 0.03, 0.15);
  assert.equal(book.trades.length, 1);
  assert.equal(book.trades[0].entryDate, series[2].date);
  assert.equal(book.trades[0].reason, 'target');
});

test('365 nights leave 90% of the price result, for a trade and for a hold', () => {
  const flat = bars([
    [100, 100, 100, 100],
    [100, 101, 99, 100],
  ]);
  const oneNight = runBook(flat, [true, false], 0, 1, 0.03, 0.15, 0.1);
  assert.equal(oneNight.trades[0].reason, 'mark');
  assert.ok(Math.abs(oneNight.totalReturn - (0.9 ** (1 / 365) - 1)) < 1e-12);

  const weekend = bars([
    [100, 100, 100, 100],
    [100, 101, 99, 100],
  ]);
  weekend[0].date = '2020-01-03';
  weekend[1].date = '2020-01-06';
  const threeNights = runBook(weekend, [true, false], 0, 1, 0.03, 0.15, 0.1);
  assert.ok(Math.abs(threeNights.totalReturn - (0.9 ** (3 / 365) - 1)) < 1e-12);

  const year = Array.from({ length: 366 }, (_, index) => {
    const date = new Date(Date.UTC(2019, 0, 1 + index)).toISOString().slice(0, 10);
    return { date, open: 100, high: 101, low: 99, close: 100, adjClose: 100, volume: 1 };
  });
  const tradedYear = runBook(year, [true, ...year.slice(1).map(() => false)], 0, year.length - 1, 0.03, 0.15, 0.1);
  const heldYear = holdBook(year, 0, year.length - 1, 0.1);
  assert.ok(Math.abs(tradedYear.totalReturn - -0.1) < 1e-12);
  assert.ok(Math.abs(heldYear.totalReturn - -0.1) < 1e-12);
  assert.ok(Math.abs(heldYear.maxDrawdown - -0.1) < 1e-12);
});

test('profit ratio compares closed trades one for one, and a hold has none', () => {
  const series = bars([
    [100, 100, 100, 100],
    [100, 104, 100, 100],
    [100, 100, 80, 90],
  ]);
  const book = runBook(series, [true, true, false], 0, 2, 0.03, 0.15);
  assert.equal(book.wins, 1);
  assert.equal(book.losses, 1);
  assert.ok(Math.abs((book.avgTrade ?? 0) - (0.03 - 0.15) / 2) < 1e-12);
  assert.ok(Math.abs((book.profitRatio ?? 0) - 0.03 / 0.15) < 1e-12);
  assert.equal(holdBook(series, 0, 2).profitRatio, null);
});

test('holding is the close-to-close change, and its drawdown uses the closes', () => {
  const series = bars([
    [100, 100, 100, 100],
    [50, 50, 50, 50],
    [80, 80, 80, 80],
  ]);
  const held = holdBook(series, 0, 2);
  assert.ok(Math.abs(held.totalReturn - -0.2) < 1e-12);
  assert.ok(Math.abs(held.maxDrawdown - -0.5) < 1e-12);
});

function bars(rows: number[][]): Bar[] {
  return rows.map((row, index) => ({
    date: `2020-01-${String(index + 1).padStart(2, '0')}`,
    open: row[0],
    high: row[1],
    low: row[2],
    close: row[3],
    adjClose: row[3],
    volume: 1,
  }));
}
