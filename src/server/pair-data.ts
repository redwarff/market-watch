import type { CandleBar } from '@/lib/types';
import { barRequest, isStudyInterval, isStudyRange, resolveStudySymbol, type StudyInterval, type StudyRange } from '@/lib/pair';
import { spotBars } from '@/providers/biquote';
import { YahooHistory } from '@/providers/yahoo';

export type PairLoad = {
  base: { symbol: string; bars: CandleBar[]; source: 'spot' | 'yahoo' };
  compare: { symbol: string; bars: CandleBar[]; source: 'spot' | 'yahoo' };
  interval: StudyInterval;
  range: StudyRange;
  truncated: boolean;
};

const FRESH_MS = 60_000;
const cache = new Map<string, { at: number; bars: CandleBar[]; source: 'spot' | 'yahoo' }>();

const YAHOO_INTERVAL: Record<StudyInterval, string | null> = {
  '15m': '15m',
  '1h': '60m',
  '4h': null,
  '1d': '1d',
};

function yahooSymbols(symbol: string): string[] {
  if (symbol === 'BTCUSD') return ['BTC-USD'];
  if (symbol === 'ETHUSD') return ['ETH-USD'];
  return [symbol];
}

async function loadOne(symbol: string, interval: StudyInterval, range: StudyRange, limit: number): Promise<{ bars: CandleBar[]; source: 'spot' | 'yahoo' }> {
  const key = `${symbol}|${interval}|${limit}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return { bars: hit.bars, source: hit.source };
  let bars: CandleBar[] = [];
  let source: 'spot' | 'yahoo' = 'spot';
  try {
    bars = await spotBars(symbol, interval, limit);
  } catch (error) {
    console.error('[pair]', symbol, error instanceof Error ? error.message : error);
  }
  if (bars.length < 2) {
    const yahooInterval = YAHOO_INTERVAL[interval];
    if (yahooInterval) {
      const yahoo = new YahooHistory();
      for (const candidate of yahooSymbols(symbol)) {
        try {
          const next = await yahoo.history(candidate, yahooInterval, range);
          if (next.length >= 2) {
            bars = next;
            source = 'yahoo';
            break;
          }
        } catch (error) {
          console.error('[pair]', candidate, error instanceof Error ? error.message : error);
        }
      }
    }
  }
  if (bars.length < 2) throw new Error(`No candles for ${symbol}.`);
  cache.set(key, { at: Date.now(), bars, source });
  return { bars, source };
}

export async function loadPair(baseInput: string, compareInput: string, intervalInput: string, rangeInput: string): Promise<PairLoad> {
  const base = resolveStudySymbol(baseInput);
  const compare = resolveStudySymbol(compareInput);
  if (!base || !compare) throw new Error('Enter a symbol such as XAUUSD, XAGUSD, or NVDA.');
  if (base === compare) throw new Error('Pick two different symbols.');
  if (!isStudyInterval(intervalInput) || !isStudyRange(rangeInput)) throw new Error('That range or candle size is not available.');
  const request = barRequest(rangeInput, intervalInput);
  const [baseBars, compareBars] = await Promise.all([
    loadOne(base, intervalInput, rangeInput, request.limit),
    loadOne(compare, intervalInput, rangeInput, request.limit),
  ]);
  return {
    base: { symbol: base, ...baseBars },
    compare: { symbol: compare, ...compareBars },
    interval: intervalInput,
    range: rangeInput,
    truncated: request.wanted > request.cap,
  };
}
