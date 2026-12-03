import assert from 'node:assert/strict';
import test from 'node:test';
import { downFraction, medianDownFraction, ordinaryEvents } from './ordinary.ts';
import type { RecoveryEvent } from './recovery.ts';
import type { Bar } from './types.ts';

test('a close of 92 under a high of 100 leaves the floor 13.0% below the close', () => {
  const fraction = downFraction(92, 100);
  assert.ok(fraction != null);
  assert.ok(Math.abs(fraction - 12 / 92) < 1e-12);
  assert.equal(downFraction(80, 100), null);
});

test('ordinary days with equal 3% distances resolve like a symmetric race', () => {
  const series = bars([100, 100, 103, 100, 97]);
  series[2].high = 103;
  series[4].low = 97;
  const events = ordinaryEvents(series, 0, null, 0.03);
  assert.equal(events[0].hit, 'up');
  assert.equal(events[0].date, series[0].date);
  assert.ok(events[1].index > events[0].resolvedIndex);
});

test('the median floor distance ignores entries already through the floor', () => {
  const median = medianDownFraction([event(92, 100, 'up'), event(80, 100, 'already'), event(90, 100, 'down')]);
  const low = 10 / 90;
  const high = 12 / 92;
  assert.ok(median != null);
  assert.ok(Math.abs(median - (low + high) / 2) < 1e-12);
});

function event(close: number, peak: number, hit: RecoveryEvent['hit']): RecoveryEvent {
  return {
    date: '2020-01-02',
    index: 1,
    hit,
    resolvedOn: '2020-01-03',
    resolvedIndex: 2,
    sessions: 1,
    peak,
    close,
    nullShare: null,
  };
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
