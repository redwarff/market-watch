import type { Bar } from './types.ts';
import type { SplitEvent } from './yahoo.ts';

/**
 * Yahoo's daily open, high, low, and close are already split-adjusted.
 * A split is applied here only when the ex-date gap is still sitting in the tape.
 */
export function splitsInPrices(bars: Bar[], splits: SplitEvent[]): SplitEvent[] {
  return splits.filter((split) => splitGapRemains(bars, split));
}

function splitGapRemains(bars: Bar[], split: SplitEvent): boolean {
  const ratio = split.numerator / split.denominator;
  if (!(ratio > 0) || Math.abs(Math.log(ratio)) < Math.log(1.05)) return false;
  const ex = bars.findIndex((bar) => bar.date >= split.date);
  if (ex <= 0) return false;
  const priceRatio = bars[ex - 1].close / bars[ex].close;
  const match = priceRatio / ratio;
  return match > 0.67 && match < 1.5;
}

/**
 * Scale traded open, high, low, and close into today's share count.
 * A bar on or after the ex-date is already in post-split prices, so only earlier bars move.
 * Dividends stay in the price. `adjClose` is left as Yahoo reported it.
 */
export function splitAdjust(bars: Bar[], splits: SplitEvent[]): Bar[] {
  const factors = splitFactors(
    bars.map((bar) => bar.date),
    splits,
  );
  return bars.map((bar, index) => {
    const factor = factors[index];
    if (factor === 1) return bar;
    return {
      ...bar,
      open: bar.open * factor,
      high: bar.high * factor,
      low: bar.low * factor,
      close: bar.close * factor,
    };
  });
}

export function splitFactors(dates: string[], splits: SplitEvent[]): number[] {
  for (const split of splits) {
    if (!(split.numerator > 0) || !(split.denominator > 0)) {
      throw new Error(`Split on ${split.date} has a bad ratio ${split.numerator}:${split.denominator}.`);
    }
  }
  const factors = dates.map(() => 1);
  for (const split of splits) {
    const ratio = split.denominator / split.numerator;
    for (let i = 0; i < dates.length; i += 1) {
      if (dates[i] < split.date) factors[i] *= ratio;
    }
  }
  return factors;
}
