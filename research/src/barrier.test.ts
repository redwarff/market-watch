import assert from 'node:assert/strict';
import test from 'node:test';
import { crossingEvents, drawdownFlags, resolvePath, wilson } from './barrier.ts';
import type { Bar } from './types.ts';

test('a path reports whichever 3% side prints first, and a same-day span is a tie', () => {
  const down = bars([100, 100, 94, 93, 92]);
  down[3].low = 90;
  assert.equal(resolvePath(down, 2, 0.03, 10).hit, 'down');

  const up = bars([100, 100, 94, 98, 99]);
  up[3].high = 97;
  assert.equal(resolvePath(up, 2, 0.03, 10).hit, 'up');

  const tie = bars([100, 100, 94, 94, 94]);
  tie[3].high = 97;
  tie[3].low = 90;
  assert.equal(resolvePath(tie, 2, 0.03, 10).hit, 'tie');

  const open = bars([100, 100, 100, 100, 100]);
  assert.equal(resolvePath(open, 0, 0.03, 2).hit, 'open');
});

test('a dip crossing 5% fires once, and the next dip waits until that path finishes', () => {
  const series = bars([100, 100, 100, 100, 100, 94, 93]);
  series[6].low = 90;
  const flags = drawdownFlags(series, 5, 0.05, 5);
  assert.equal(flags[4], false);
  assert.equal(flags[5], true);
  assert.equal(flags[6], true);
  const events = crossingEvents(series, flags);
  assert.equal(events.length, 1);
  assert.equal(events[0].date, series[5].date);
  assert.equal(events[0].hit, 'down');
});

test('earlier drawdown flags do not change when later bars are appended', () => {
  const series = risingThenFlat(80);
  const before = drawdownFlags(series, 21, 0.05, 21);
  const extra = risingThenFlat(30).map((bar, index) => ({ ...bar, date: `2099-01-${String(index + 1).padStart(2, '0')}` }));
  const after = drawdownFlags(series.concat(extra), 21, 0.05, 21);
  assert.deepEqual(after.slice(0, before.length), before);
});

test('wilson interval shrinks around a repeated result', () => {
  const wide = wilson(7, 10);
  const narrow = wilson(70, 100);
  assert.ok(wide[0] != null && wide[1] != null && narrow[0] != null && narrow[1] != null);
  assert.ok(narrow[1] - narrow[0] < wide[1] - wide[0]);
  assert.ok(wide[0] < 0.7 && wide[1] > 0.7);
});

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

function risingThenFlat(count: number): Bar[] {
  return Array.from({ length: count }, (_, index) => {
    const close = index < 30 ? 100 + index : 120;
    return {
      date: `2010-01-${String((index % 28) + 1).padStart(2, '0')}`,
      open: close,
      high: close,
      low: close,
      close,
      adjClose: close,
      volume: 1,
    };
  });
}
