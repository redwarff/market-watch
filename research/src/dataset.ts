import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { splitAdjust, splitsInPrices } from './adjust.ts';
import { barsHash } from './hash.ts';
import type { Bar } from './types.ts';
import { downloadDaily, downloadSpyDaily, type Download } from './yahoo.ts';

export type PriceBasis = 'traded' | 'split-adjusted';

export type Snapshot = {
  symbol: string;
  barSize: '1d';
  source: 'yahoo-chart-v8';
  contentHash: string;
  priceBasis: PriceBasis;
  splits: Download['splits'];
  dividendCount: number;
  /** The series the studies read. SPY is the traded tape. Other names are split-adjusted. */
  bars: Bar[];
};

export function snapshotPath(dataDir: string, symbol = 'SPY'): string {
  return path.join(dataDir, `${symbol.toLowerCase()}-1d.json`);
}

export async function loadSpySnapshot(dataDir: string, refresh: boolean): Promise<Snapshot> {
  const file = snapshotPath(dataDir, 'SPY');
  if (!refresh) {
    try {
      return readSnapshot(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  const downloaded = await downloadSpyDaily();
  const snapshot = seal('SPY', downloaded, 'traded');
  assertSpyHistory(snapshot.bars);
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(file, JSON.stringify(snapshot));
  return readSnapshot(file);
}

/** Daily history for one ticker. Prices are split-adjusted so a split is not a crash. */
export async function loadSymbolSnapshot(dataDir: string, symbol: string, refresh: boolean): Promise<Snapshot> {
  const ticker = symbol.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker)) throw new Error(`Symbol ${symbol} is not a ticker.`);
  const file = snapshotPath(dataDir, ticker);
  if (!refresh) {
    try {
      return readSnapshot(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  const downloaded = await downloadDaily(ticker, 0);
  const adjusted = splitAdjust(downloaded.bars, splitsInPrices(downloaded.bars, downloaded.splits));
  const snapshot = seal(ticker, { ...downloaded, bars: adjusted }, 'split-adjusted');
  assertDailyHistory(snapshot.bars);
  assertSplitGapsGone(downloaded.bars, snapshot.bars, downloaded.splits);
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(file, JSON.stringify(snapshot));
  return readSnapshot(file);
}

function seal(symbol: string, downloaded: Download, priceBasis: PriceBasis): Snapshot {
  const bars = JSON.parse(JSON.stringify(downloaded.bars)) as Bar[];
  return {
    symbol,
    barSize: '1d',
    source: 'yahoo-chart-v8',
    contentHash: barsHash(bars),
    priceBasis,
    splits: downloaded.splits,
    dividendCount: downloaded.dividendCount,
    bars,
  };
}

export function readSnapshot(file: string): Snapshot {
  const snapshot = JSON.parse(readFileSync(file, 'utf8')) as Snapshot;
  if (!snapshot.priceBasis) snapshot.priceBasis = snapshot.symbol === 'SPY' ? 'traded' : 'split-adjusted';
  const hash = barsHash(snapshot.bars);
  if (hash !== snapshot.contentHash) {
    throw new Error('Snapshot hash does not match its bars. The file was changed after it was sealed.');
  }
  if (snapshot.symbol === 'SPY') assertSpyHistory(snapshot.bars);
  else assertDailyHistory(snapshot.bars);
  return snapshot;
}

function assertDailyHistory(bars: Bar[]): void {
  if (bars.length < 1000) throw new Error(`Expected a daily history, got ${bars.length} bars.`);
  for (let i = 1; i < bars.length; i += 1) {
    if (bars[i].date <= bars[i - 1].date) throw new Error(`Bar dates are not strictly increasing at ${bars[i].date}.`);
    if (!(bars[i].close > 0) || !(bars[i].high >= bars[i].low)) throw new Error(`Bad bar on ${bars[i].date}.`);
  }
}

/** A leftover split is a one-day jump near the split ratio, up or down. */
function assertSplitGapsGone(raw: Bar[], adjusted: Bar[], splits: Download['splits']): void {
  if (splits.length === 0) return;
  let worst = 0;
  let worstDate = adjusted[0]?.date ?? '';
  for (let i = 1; i < adjusted.length; i += 1) {
    const change = adjusted[i].close / adjusted[i - 1].close - 1;
    if (Math.abs(change) > Math.abs(worst)) {
      worst = change;
      worstDate = adjusted[i].date;
    }
  }
  if (Math.abs(worst) > 0.7) {
    throw new Error(`Split adjustment left a ${(worst * 100).toFixed(0)}% day on ${worstDate}. Raw bars ${raw.length}.`);
  }
}

/** Rejects a truncated download and a date-shifted series. The 2018-12-31 close is the published unadjusted close. */
export function assertSpyHistory(bars: Bar[]): void {
  if (bars.length < 8000) throw new Error(`Expected a full daily SPY history, got ${bars.length} bars.`);
  if (bars[0]?.date !== '1993-01-29') throw new Error(`Expected SPY to start on 1993-01-29, got ${bars[0]?.date}.`);
  for (let i = 1; i < bars.length; i += 1) {
    if (bars[i].date <= bars[i - 1].date) throw new Error(`Bar dates are not strictly increasing at ${bars[i].date}.`);
  }
  const known = bars.find((bar) => bar.date === '2018-12-31');
  if (!known || Math.abs(known.close - 249.92) > 0.02) {
    throw new Error(`2018-12-31 close was ${known?.close ?? 'missing'}, expected 249.92.`);
  }
}
