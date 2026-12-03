import assert from 'node:assert/strict';
import test from 'node:test';
import { splitAdjust, splitsInPrices } from './adjust.ts';
import type { Bar } from './types.ts';

test('a 2-for-1 split scales earlier bars and leaves the ex-date alone', () => {
  const series = bars([200, 200, 100, 101]);
  const adjusted = splitAdjust(series, [{ date: series[2].date, numerator: 2, denominator: 1 }]);
  assert.deepEqual(adjusted.map((bar) => bar.close), [100, 100, 100, 101]);
  assert.equal(adjusted[0].high, 100);
  assert.equal(adjusted[2].high, 100);
  assert.equal(adjusted[0].adjClose, 200);
});

test('two splits stack, and an ex-date between sessions scales only earlier bars', () => {
  const series = bars([400, 200, 100]);
  series[1].date = '2020-01-03';
  series[2].date = '2020-01-06';
  const adjusted = splitAdjust(series, [
    { date: '2020-01-02', numerator: 2, denominator: 1 },
    { date: '2020-01-04', numerator: 2, denominator: 1 },
  ]);
  assert.deepEqual(adjusted.map((bar) => round(bar.close)), [100, 100, 100]);
});

test('a split already reflected in the closes is not applied again', () => {
  const series = bars([100, 100, 110, 108]);
  const pending = splitsInPrices(series, [{ date: series[2].date, numerator: 20, denominator: 1 }]);
  assert.equal(pending.length, 0);
  assert.deepEqual(splitAdjust(series, pending).map((bar) => bar.close), series.map((bar) => bar.close));
});

test('a 2-for-1 gap still in the closes is scaled', () => {
  const series = bars([200, 200, 100, 101]);
  const pending = splitsInPrices(series, [{ date: series[2].date, numerator: 2, denominator: 1 }]);
  assert.equal(pending.length, 1);
  assert.deepEqual(splitAdjust(series, pending).map((bar) => bar.close), [100, 100, 100, 101]);
});

test('no splits leaves the tape unchanged', () => {
  const series = bars([10, 11, 12]);
  assert.deepEqual(splitAdjust(series, []), series);
});

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function bars(closes: number[]): Bar[] {
  return closes.map((close, index) => ({
    date: `2020-01-${String(index + 1).padStart(2, '0')}`,
    open: close,
    high: close,
    low: close,
    close,
    adjClose: close,
    volume: 1,
  }));
}
