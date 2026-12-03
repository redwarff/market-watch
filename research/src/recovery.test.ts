import assert from 'node:assert/strict';
import test from 'node:test';
import { crossingEvents, drawdownFlags } from './barrier.ts';
import { distanceShare, referencePeak, resolveRecovery, scoreEntries, separatePaths } from './recovery.ts';
import type { Bar } from './types.ts';

test('the race is +3% from the close against 20% under the high', () => {
  const up = bars([100, 100, 92, 93]);
  up[3].high = 92 * 1.03;
  assert.equal(resolveRecovery(up, 2, 100).hit, 'up');

  const down = bars([100, 100, 92, 90]);
  down[3].low = 80;
  assert.equal(resolveRecovery(down, 2, 100).hit, 'down');

  const tie = bars([100, 100, 92, 92]);
  tie[3].high = 92 * 1.03;
  tie[3].low = 80;
  assert.equal(resolveRecovery(tie, 2, 100).hit, 'tie');

  const already = bars([100, 100, 80]);
  assert.equal(resolveRecovery(already, 2, 100).hit, 'already');

  const censored = bars([100, 100, 92, 92, 92]);
  assert.equal(resolveRecovery(censored, 2, 100).hit, 'censored');
});

test('at a close of 92 under a high of 100, distance alone puts the bounce at 81%', () => {
  const share = distanceShare(92, 100);
  assert.ok(share != null);
  assert.ok(Math.abs(share - 12 / (92 * 0.03 + 12)) < 1e-12);
  assert.equal(distanceShare(80, 100), null);
});

test('scored dates are the same crossing dates, and the peak is the one the flag used', () => {
  const series = bars([100, 100, 100, 100, 100, 92, 96, 91]);
  series[6].high = 96;
  const flags = drawdownFlags(series, 5, 0.05, 5);
  const entries = crossingEvents(series, flags);
  const scored = scoreEntries(series, entries.map((entry) => entry.index), 5);
  assert.deepEqual(scored.map((event) => event.date), entries.map((entry) => entry.date));
  assert.ok(scored.length >= 1);
  for (const event of scored) {
    const peak = referencePeak(series, event.index, 5);
    assert.equal(event.peak, peak);
    assert.ok(1 - event.close / peak >= 0.05 - 1e-9);
  }
});

test('a new entry during an open race is not a separate path', () => {
  const first = event(0, 5, 'up');
  const nested = event(3, 4, 'up');
  const later = event(6, 7, 'down');
  const kept = separatePaths([first, nested, later]);
  assert.deepEqual(kept.map((item) => item.index), [0, 6]);
});

function event(index: number, resolvedIndex: number, hit: 'up' | 'down'): ReturnType<typeof scoreEntries>[number] {
  return {
    date: `2020-01-${String(index + 1).padStart(2, '0')}`,
    index,
    hit,
    resolvedOn: `2020-01-${String(resolvedIndex + 1).padStart(2, '0')}`,
    resolvedIndex,
    sessions: resolvedIndex - index,
    peak: 100,
    close: 92,
    nullShare: 0.8,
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
