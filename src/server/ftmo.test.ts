import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  catalogFromApi,
  commissionPerLot,
  commissionRate,
  annualSwapPercent,
  formatPerThousand,
  formatRate,
  matchFtmoCode,
  summarizeHours,
  swapRate,
  type FtmoSpec,
} from '../lib/ftmo';

const CODES = ['NVDA', 'XAU/USD', 'BTCUSD', 'META', 'GOOG'];

function spec(overrides: Partial<FtmoSpec> & Pick<FtmoSpec, 'code'>): FtmoSpec {
  return {
    displayCode: overrides.code,
    name: overrides.code,
    assetClass: 'Equities CFD',
    contractSize: 1,
    digits: 2,
    swapLong: 0,
    swapShort: 0,
    swapType: 'points',
    commission: 0,
    commissionType: 'percent',
    leverageStandard: 1,
    leverageSwing: 1,
    marginPercent: 100,
    maxTradeVolume: 1,
    active: true,
    ...overrides,
  };
}

test('watch symbols map to the FTMO ticker, including gold and bitcoin', () => {
  assert.equal(matchFtmoCode('NVDA', CODES), 'NVDA');
  assert.equal(matchFtmoCode('GOOG', CODES), 'GOOG');
  assert.equal(matchFtmoCode('GC=F', CODES), 'XAU/USD');
  assert.equal(matchFtmoCode('BTC-USD', CODES), 'BTCUSD');
  assert.equal(matchFtmoCode('ABVX', CODES), null);
});

test('stock commission is the round trip, in percent and per $1,000', () => {
  const stock = spec({ code: 'NVDA', commission: 0.004, commissionType: 'percent' });
  const rate = commissionRate(stock, 250);
  assert.ok(rate);
  assert.equal(formatRate(rate.percent), '0.004%');
  assert.equal(formatPerThousand(rate.perThousand), '$0.040');
  assert.ok(Math.abs((commissionPerLot(stock, 250) ?? 0) - 0.01) < 1e-9);
});

test('a flat commission converts through the contract notional', () => {
  const forex = spec({
    code: 'EUR/USD',
    assetClass: 'Forex',
    contractSize: 100_000,
    commission: 5,
    commissionType: 'flat_USD',
  });
  const rate = commissionRate(forex, 1.1);
  assert.ok(rate);
  assert.ok(Math.abs(rate.perThousand - (5 / 110_000) * 1000) < 1e-9);
  assert.equal(commissionPerLot(forex, 1.1), 5);
});

test('point swaps are the nightly charge, scaled to the watch price', () => {
  const gold = spec({
    code: 'XAU/USD',
    assetClass: 'Metals CFD',
    contractSize: 100,
    digits: 2,
    swapType: 'points',
    swapLong: -85,
  });
  const rate = swapRate(gold.swapLong, gold, 4000);
  assert.ok(rate);
  assert.ok(Math.abs(rate.perThousand - -0.2125) < 1e-9);
  assert.ok(Math.abs(rate.percent - -0.02125) < 1e-9);
  assert.ok(Math.abs(annualSwapPercent(rate.percent) - -7.65) < 1e-9);
  assert.equal(swapRate(-14.81, spec({ code: 'META' }), null), null);
});

test('a percentage swap is an annual rate divided by 360', () => {
  const bitcoin = spec({ code: 'BTCUSD', assetClass: 'Crypto CFD', swapType: 'percentage', swapLong: -30 });
  const rate = swapRate(-30, bitcoin, null);
  assert.ok(rate);
  assert.ok(Math.abs(rate.percent - -30 / 360) < 1e-12);
  assert.ok(Math.abs(rate.perThousand - (-30 / 100 / 360) * 1000) < 1e-12);
  assert.ok(Math.abs(annualSwapPercent(rate.percent) - -30) < 1e-9);
  assert.equal(formatPerThousand(rate.perThousand), '−$0.83');
});

test('US stock hours land on the Prague afternoon, with a long overnight break', () => {
  const sessions = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((day) => ({
    start: `${day}T14:35:00.000Z`,
    end: `${day}T21:00:00.000Z`,
  }));
  const hours = summarizeHours(sessions);
  assert.deepEqual(hours.lines, ['Mon–Fri 15:35–22:00']);
  assert.equal(hours.holdOvernight, false);
  assert.equal(hours.holdWeekend, false);
  assert.ok(hours.breaks.some((item) => item.kind === 'daily' && item.minutes === 17 * 60 + 35));
  assert.ok(hours.breaks.some((item) => item.kind === 'weekend'));
});

test('summer stock sessions keep the same Prague clock', () => {
  const sessions = ['2026-07-06', '2026-07-07', '2026-07-08', '2026-07-09', '2026-07-10'].map((day) => ({
    start: `${day}T13:35:00.000Z`,
    end: `${day}T20:00:00.000Z`,
  }));
  assert.deepEqual(summarizeHours(sessions).lines, ['Mon–Fri 15:35–22:00']);
});

test('gold trades Sunday night through Friday evening in Prague', () => {
  const sessions = [
    ['2026-12-06T23:05:00.000Z', '2026-12-07T21:50:00.000Z'],
    ['2026-12-07T23:05:00.000Z', '2026-12-08T21:50:00.000Z'],
    ['2026-12-08T23:05:00.000Z', '2026-12-09T21:50:00.000Z'],
    ['2026-12-09T23:05:00.000Z', '2026-12-10T21:50:00.000Z'],
    ['2026-12-10T23:05:00.000Z', '2026-12-11T21:50:00.000Z'],
  ].map(([start, end]) => ({ start, end }));
  const hours = summarizeHours(sessions);
  assert.deepEqual(hours.lines, ['Mon–Fri 00:05–22:50']);
  assert.equal(hours.holdOvernight, true);
  assert.equal(hours.holdWeekend, false);
  assert.ok(hours.breaks.some((item) => item.kind === 'daily' && item.minutes === 75));
});

test('bitcoin stays open through the weekend, with a longer break into Sunday', () => {
  const sessions = [
    ['2026-12-06T22:05:00.000Z', '2026-12-07T21:55:00.000Z'],
    ['2026-12-07T22:05:00.000Z', '2026-12-08T21:55:00.000Z'],
    ['2026-12-08T22:05:00.000Z', '2026-12-09T21:55:00.000Z'],
    ['2026-12-09T22:05:00.000Z', '2026-12-10T21:55:00.000Z'],
    ['2026-12-10T22:05:00.000Z', '2026-12-11T21:55:00.000Z'],
    ['2026-12-11T22:05:00.000Z', '2026-12-12T21:55:00.000Z'],
    ['2026-12-12T23:05:00.000Z', '2026-12-13T21:55:00.000Z'],
  ].map(([start, end]) => ({ start, end }));
  const hours = summarizeHours(sessions);
  assert.deepEqual(hours.lines, ['Mon–Fri 00:00–22:55, 23:05–00:00', 'Sat 00:00–22:55', 'Sun 00:05–22:55, 23:05–00:00']);
  assert.equal(hours.holdOvernight, true);
  assert.equal(hours.holdWeekend, true);
  assert.ok(hours.breaks.some((item) => item.kind === 'daily' && item.minutes === 10));
  assert.ok(hours.breaks.some((item) => item.label === 'before Sunday' && item.minutes === 70));
});

test('the symbols payload keeps the fields the page needs', () => {
  const catalog = catalogFromApi({
    data: {
      symbols: [
        {
          code: 'XAU/USD',
          displayCode: 'XAU/USD',
          name: 'Gold vs US Dollar, Spot CFD',
          assetClass: 'Metals CFD',
          contractSize: 100,
          digits: 2,
          swapLong: -85,
          swapShort: -27,
          swapType: 'points',
          commission: 0.0014,
          commissionType: 'percent',
          leverageStandard: 50,
          leverageSwing: 15,
          marginPercent: 2,
          maxTradeVolume: 100,
          active: true,
        },
      ],
      tradingHours: [{ symbolCode: 'XAU/USD', start: '2026-12-07T23:05:00.000Z', end: '2026-12-08T21:50:00.000Z' }],
    },
  });
  assert.equal(catalog.symbols[0].commission, 0.0014);
  assert.equal(catalog.sessions['XAU/USD'][0].start, '2026-12-07T23:05:00.000Z');
});
