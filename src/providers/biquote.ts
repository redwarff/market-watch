import type { CandleBar } from '@/lib/types';

const ROOT = 'https://biquote.io/api';

type SpotBar = {
  openTime?: string;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
  tickVolume?: number;
};

/** Free spot and CFD candles. No key. The feed keeps a rolling window, not a full archive. */
export async function spotBars(symbol: string, interval: string, limit: number): Promise<CandleBar[]> {
  const url = new URL(`${ROOT}/${encodeURIComponent(symbol)}/ohlc`);
  url.searchParams.set('interval', interval);
  url.searchParams.set('limit', String(limit));
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'market-watch' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Spot feed ${response.status} for ${symbol}.`);
  const body = (await response.json()) as { bars?: SpotBar[] };
  const bars: CandleBar[] = [];
  for (const bar of body.bars ?? []) {
    const time = bar.openTime ? Math.floor(Date.parse(bar.openTime) / 1000) : Number.NaN;
    const open = Number(bar.open);
    const high = Number(bar.high);
    const low = Number(bar.low);
    const close = Number(bar.close);
    if (!Number.isFinite(time) || time <= 0) continue;
    if (![open, high, low, close].every((value) => Number.isFinite(value) && value > 0)) continue;
    if (high < low) continue;
    bars.push({
      time,
      open,
      high,
      low,
      close,
      volume: Number(bar.volume) > 0 ? Number(bar.volume) : Number(bar.tickVolume) || 0,
    });
  }
  const unique = new Map<number, CandleBar>();
  for (const bar of bars) unique.set(bar.time, bar);
  return [...unique.values()].sort((a, b) => a.time - b.time);
}
