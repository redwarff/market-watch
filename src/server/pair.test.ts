import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CandleBar } from '@/lib/types';
import {
  alignBars,
  barRequest,
  divergenceStats,
  halfLife,
  pairReport,
  pearson,
  presentPair,
  resolveStudySymbol,
  volMatched,
  zscores,
} from '@/lib/pair';

function bar(time: number, close: number): CandleBar {
  return { time, open: close, high: close, low: close, close, volume: 0 };
}

test('gold and silver names resolve, and a blank symbol does not', () => {
  assert.equal(resolveStudySymbol('xauusd'), 'XAUUSD');
  assert.equal(resolveStudySymbol('gold'), 'XAUUSD');
  assert.equal(resolveStudySymbol('silver'), 'XAGUSD');
  assert.equal(resolveStudySymbol('btc-usd'), 'BTCUSD');
  assert.equal(resolveStudySymbol('NVDA'), 'NVDA');
  assert.equal(resolveStudySymbol(''), null);
});

test('a one-year daily request fits the feed, and an hourly month does not', () => {
  const year = barRequest('1y', '1d');
  assert.equal(year.limit, 366);
  assert.equal(year.wanted > year.cap, false);
  const month = barRequest('1mo', '1h');
  assert.equal(month.limit, month.cap);
  assert.equal(month.wanted > month.cap, true);
});

test('alignment keeps only shared bars', () => {
  const rows = alignBars([bar(1, 10), bar(2, 11), bar(4, 12)], [bar(2, 20), bar(3, 21), bar(4, 22)]);
  assert.deepEqual(rows.map((row) => row.time), [2, 4]);
  assert.equal(rows[0].compare.close, 20);
});

test('identical returns correlate at one, and opposite returns at minus one', () => {
  assert.equal(pearson([1, 2, 3, 4], [1, 2, 3, 4]), 1);
  assert.ok((pearson([1, 2, 3, 4], [4, 3, 2, 1]) ?? 0) < -0.99);
});

test('z-scores of an even series sit on the sample standard deviation', () => {
  const scores = zscores([1, 2, 3]);
  assert.ok(scores);
  assert.ok(Math.abs((scores?.[0] ?? 0) + 1) < 1e-12);
  assert.ok(Math.abs(scores?.[1] ?? 1) < 1e-12);
  assert.ok(Math.abs((scores?.[2] ?? 0) - 1) < 1e-12);
});

test('vol matching gives the wilder series the same return size', () => {
  const steps = [0.01, -0.02, 0.015, 0.005, -0.01, 0.02, 0, 0.01];
  const grow = (returns: number[], start: number) => {
    const out = [start];
    for (const step of returns) out.push(out[out.length - 1] * Math.exp(step));
    return out;
  };
  const matched = volMatched(grow(steps, 50), grow(steps.map((step) => step * 2), 10));
  assert.ok(matched);
  for (let i = 0; i < (matched?.base.length ?? 0); i += 1) {
    assert.ok(Math.abs((matched?.base[i] ?? 0) - (matched?.compare[i] ?? 0)) < 1e-8);
  }
});

test('a noiseless pullback has the discrete half-life', () => {
  const levels = [1];
  for (let i = 0; i < 40; i += 1) levels.push(levels[i] * 0.9);
  const life = halfLife(levels);
  assert.ok(life?.bars);
  assert.ok(Math.abs((life?.bars ?? 0) - Math.log(2) / -Math.log(0.9)) < 1e-9);
});

test('one stretch that comes back is a completed spell', () => {
  const base = [0, 0, 0, 2, 2, 0, 3];
  const compare = [0, 0, 0, 0, 0, 0, 0];
  const stats = divergenceStats(base, compare);
  assert.equal(stats?.spells, 2);
  assert.equal(stats?.completed, 1);
  assert.equal(stats?.medianBars, 2);
  assert.equal(stats?.open, true);
  assert.equal(stats?.openBars, 1);
});

test('matching percentage paths leave no indexed gap', () => {
  const rows = [1, 2, 3, 4, 5].map((close, i) => ({
    time: i + 1,
    base: bar(i + 1, close * 10),
    compare: bar(i + 1, close),
  }));
  const report = pairReport(rows);
  assert.equal(report.bars, 5);
  assert.equal(report.correlation, 1);
  assert.equal(report.ratioLast, 10);
  assert.equal(report.ratioZ, null);
  assert.equal(report.indexGap, 0);
  const indexed = presentPair(rows, 'index');
  assert.equal(indexed?.baseCandles?.[0].close, 100);
  assert.equal(indexed?.compareLine[0].value, 100);
  assert.equal(indexed?.compareLine.at(-1)?.value, 500);
  assert.equal(indexed?.dualScale, false);
  assert.equal(presentPair(rows, 'price')?.dualScale, true);
});
