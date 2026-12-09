import type { CandleBar } from '@/lib/types';

/** A bar counts as apart when the two z-scores differ by more than this. */
export const DIVERGENCE_Z = 1;
const ROLLING = 20;
const MIN_HALF_LIFE = 30;

export type StudyInterval = '15m' | '1h' | '4h' | '1d';
export type StudyRange = '5d' | '1mo' | '3mo' | '6mo' | '1y' | '2y';
export type NormMode = 'price' | 'index' | 'zscore' | 'vol';

export const STUDY_INTERVALS: { id: StudyInterval; label: string }[] = [
  { id: '15m', label: '15m' },
  { id: '1h', label: '1h' },
  { id: '4h', label: '4h' },
  { id: '1d', label: '1d' },
];

export const STUDY_RANGES: { id: StudyRange; label: string }[] = [
  { id: '5d', label: '5D' },
  { id: '1mo', label: '1M' },
  { id: '3mo', label: '3M' },
  { id: '6mo', label: '6M' },
  { id: '1y', label: '1Y' },
  { id: '2y', label: '2Y' },
];

export const NORM_MODES: { id: NormMode; label: string; text: string }[] = [
  {
    id: 'price',
    label: 'Price',
    text: 'Each symbol keeps its own axis, so both stay visible when the prices are far apart. The shapes are not on a common scale.',
  },
  {
    id: 'index',
    label: 'Indexed',
    text: 'Both start at 100. The chart is percentage performance from the first bar. The wilder symbol still swings more, because that is the real percentage move.',
  },
  {
    id: 'zscore',
    label: 'Z-score',
    text: 'Each symbol is drawn in units of its own typical distance from its average. One unit is one standard deviation for that symbol. A gap means they sit in different parts of their own ranges.',
  },
  {
    id: 'vol',
    label: 'Vol-matched',
    text: 'The compare symbol’s bar-to-bar returns are scaled so a typical move matches the base. Both are then rebuilt from 100. If they still separate, the direction diverged, not only the size.',
  },
];

const ALIASES: Record<string, string> = {
  GOLD: 'XAUUSD',
  XAU: 'XAUUSD',
  'XAUUSD=X': 'XAUUSD',
  SILVER: 'XAGUSD',
  XAG: 'XAGUSD',
  'XAGUSD=X': 'XAGUSD',
  BITCOIN: 'BTCUSD',
  BTC: 'BTCUSD',
  'BTC-USD': 'BTCUSD',
};

/** Turn a typed symbol into the form the study feeds use. */
export function resolveStudySymbol(input: string): string | null {
  const raw = input.trim().toUpperCase();
  if (!raw || raw.length > 15) return null;
  const mapped = ALIASES[raw] ?? raw;
  if (!/^[A-Z][A-Z0-9.=-]{0,14}$/.test(mapped)) return null;
  return mapped;
}

export function isStudyInterval(value: string): value is StudyInterval {
  return STUDY_INTERVALS.some((item) => item.id === value);
}

export function isStudyRange(value: string): value is StudyRange {
  return STUDY_RANGES.some((item) => item.id === value);
}

/** How many bars a range would like, and how many the free spot feed actually keeps. */
export function barRequest(range: StudyRange, interval: StudyInterval): { wanted: number; cap: number; limit: number } {
  const days: Record<StudyRange, number> = { '5d': 5, '1mo': 31, '3mo': 92, '6mo': 183, '1y': 366, '2y': 732 };
  const perDay: Record<StudyInterval, number> = { '15m': 96, '1h': 24, '4h': 6, '1d': 1 };
  const cap: Record<StudyInterval, number> = { '15m': 192, '1h': 168, '4h': 180, '1d': 500 };
  const wanted = Math.max(10, Math.ceil(days[range] * perDay[interval]));
  return { wanted, cap: cap[interval], limit: Math.min(wanted, cap[interval]) };
}

export type AlignedBar = { time: number; base: CandleBar; compare: CandleBar };

export function alignBars(base: CandleBar[], compare: CandleBar[]): AlignedBar[] {
  const other = new Map<number, CandleBar>();
  for (const bar of compare) {
    if (bar.close > 0 && bar.high >= bar.low) other.set(bar.time, bar);
  }
  return base
    .filter((bar) => bar.close > 0 && bar.high >= bar.low && other.has(bar.time))
    .map((bar) => ({ time: bar.time, base: bar, compare: other.get(bar.time)! }))
    .sort((a, b) => a.time - b.time);
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

export function sampleStd(values: number[]): number | null {
  if (values.length < 2) return null;
  const center = mean(values);
  if (center == null) return null;
  let sum = 0;
  for (const value of values) {
    const delta = value - center;
    sum += delta * delta;
  }
  return Math.sqrt(sum / (values.length - 1));
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Pearson correlation. The n versus n−1 divisor cancels, so this matches the sample formula. */
export function pearson(xs: number[], ys: number[]): number | null {
  const pairs: [number, number][] = [];
  const n = Math.min(xs.length, ys.length);
  for (let i = 0; i < n; i += 1) {
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) pairs.push([xs[i], ys[i]]);
  }
  if (pairs.length < 3) return null;
  let sx = 0;
  let sy = 0;
  for (const [x, y] of pairs) {
    sx += x;
    sy += y;
  }
  const mx = sx / pairs.length;
  const my = sy / pairs.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const [x, y] of pairs) {
    const dx = x - mx;
    const dy = y - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx === 0 || syy === 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

/** Ordinary least squares of y on x. Slope is the beta when y and x are returns. */
export function ols(xs: number[], ys: number[]): { slope: number; intercept: number } | null {
  const pairs: [number, number][] = [];
  const n = Math.min(xs.length, ys.length);
  for (let i = 0; i < n; i += 1) {
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) pairs.push([xs[i], ys[i]]);
  }
  if (pairs.length < 3) return null;
  let sx = 0;
  let sy = 0;
  for (const [x, y] of pairs) {
    sx += x;
    sy += y;
  }
  const mx = sx / pairs.length;
  const my = sy / pairs.length;
  let sxx = 0;
  let sxy = 0;
  for (const [x, y] of pairs) {
    const dx = x - mx;
    sxx += dx * dx;
    sxy += dx * (y - my);
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

export function logReturns(closes: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i += 1) {
    const prev = closes[i - 1];
    const next = closes[i];
    out.push(prev > 0 && next > 0 ? Math.log(next / prev) : Number.NaN);
  }
  return out;
}

export function zscores(values: number[]): number[] | null {
  const center = mean(values);
  const spread = sampleStd(values);
  if (center == null || spread == null || spread === 0) return null;
  return values.map((value) => (value - center) / spread);
}

export type Divergence = {
  spells: number;
  completed: number;
  share: number;
  medianBars: number | null;
  longestBars: number;
  open: boolean;
  openBars: number;
};

/** Runs of bars where the two paths sit more than `threshold` standard deviations apart. */
export function divergenceStats(zBase: number[], zCompare: number[], threshold = DIVERGENCE_Z): Divergence | null {
  const n = Math.min(zBase.length, zCompare.length);
  if (n < 3) return null;
  const apart: boolean[] = [];
  for (let i = 0; i < n; i += 1) apart.push(Math.abs(zBase[i] - zCompare[i]) > threshold);
  const lengths: number[] = [];
  let run = 0;
  for (const flag of apart) {
    if (flag) run += 1;
    else if (run > 0) {
      lengths.push(run);
      run = 0;
    }
  }
  const open = run > 0;
  const completed = lengths.length;
  const spells = completed + (open ? 1 : 0);
  const all = open ? [...lengths, run] : lengths;
  const apartBars = apart.filter(Boolean).length;
  return {
    spells,
    completed,
    share: apartBars / n,
    medianBars: median(lengths),
    longestBars: all.length ? Math.max(...all) : 0,
    open,
    openBars: open ? run : 0,
  };
}

/**
 * Discrete half-life of a level series. Fits Δy = a + φ y_prev.
 * φ is the fraction of the gap given back each bar. The half-life is ln(2) / −ln(1+φ)
 * when the series is pulling back (−1 < φ < 0).
 */
export function halfLife(levels: number[]): { phi: number; bars: number | null } | null {
  if (levels.length < MIN_HALF_LIFE) return null;
  const lagged = levels.slice(0, -1);
  const delta = levels.slice(1).map((value, i) => value - lagged[i]);
  const fit = ols(lagged, delta);
  if (!fit) return null;
  const phi = fit.slope;
  if (!(phi < 0) || phi <= -1) return { phi, bars: null };
  return { phi, bars: Math.log(2) / -Math.log(1 + phi) };
}

export type PairReport = {
  bars: number;
  correlation: number | null;
  recentCorrelation: number | null;
  recentWindow: number | null;
  beta: number | null;
  baseVol: number | null;
  compareVol: number | null;
  volRatio: number | null;
  ratioLast: number | null;
  ratioMean: number | null;
  ratioZ: number | null;
  indexGap: number | null;
  pathGap: number | null;
  divergence: Divergence | null;
  halfLife: { phi: number; bars: number | null } | null;
};

export function pairReport(rows: AlignedBar[]): PairReport {
  const baseClose = rows.map((row) => row.base.close);
  const compareClose = rows.map((row) => row.compare.close);
  const baseRet = logReturns(baseClose);
  const compareRet = logReturns(compareClose);
  const correlation = pearson(baseRet, compareRet);
  const recentWindow = baseRet.length >= ROLLING ? ROLLING : null;
  const recentCorrelation =
    recentWindow == null ? null : pearson(baseRet.slice(-recentWindow), compareRet.slice(-recentWindow));
  const beta = ols(baseRet, compareRet)?.slope ?? null;
  const baseVol = sampleStd(baseRet.filter((value) => Number.isFinite(value)));
  const compareVol = sampleStd(compareRet.filter((value) => Number.isFinite(value)));
  const volRatio = baseVol != null && compareVol != null && baseVol > 0 ? compareVol / baseVol : null;
  const ratios = rows
    .filter((row) => row.compare.close > 0)
    .map((row) => row.base.close / row.compare.close);
  const ratioScores = zscores(ratios);
  const baseScores = zscores(baseClose);
  const compareScores = zscores(compareClose);
  const baseIndex = baseClose[0] > 0 ? (baseClose[baseClose.length - 1] / baseClose[0]) * 100 : null;
  const compareIndex = compareClose[0] > 0 ? (compareClose[compareClose.length - 1] / compareClose[0]) * 100 : null;
  const logRatio = rows
    .filter((row) => row.base.close > 0 && row.compare.close > 0)
    .map((row) => Math.log(row.base.close / row.compare.close));
  return {
    bars: rows.length,
    correlation,
    recentCorrelation,
    recentWindow,
    beta,
    baseVol,
    compareVol,
    volRatio,
    ratioLast: ratios.length ? ratios[ratios.length - 1] : null,
    ratioMean: mean(ratios),
    ratioZ: ratioScores ? ratioScores[ratioScores.length - 1] : null,
    indexGap: baseIndex != null && compareIndex != null ? baseIndex - compareIndex : null,
    pathGap: baseScores && compareScores ? baseScores[baseScores.length - 1] - compareScores[compareScores.length - 1] : null,
    divergence: baseScores && compareScores ? divergenceStats(baseScores, compareScores) : null,
    halfLife: halfLife(logRatio),
  };
}

export type LinePoint = { time: number; value: number };
export type CandlePoint = { time: number; open: number; high: number; low: number; close: number };

export type PairSeries = {
  baseCandles: CandlePoint[] | null;
  baseLine: LinePoint[] | null;
  compareLine: LinePoint[];
  dualScale: boolean;
};

function scaleCandle(bar: CandleBar, scale: (value: number) => number): CandlePoint {
  return {
    time: bar.time,
    open: scale(bar.open),
    high: scale(bar.high),
    low: scale(bar.low),
    close: scale(bar.close),
  };
}

/** Rebuild both closes from log returns, with the compare returns scaled to the base volatility. */
export function volMatched(baseClose: number[], compareClose: number[]): { base: number[]; compare: number[] } | null {
  const baseRet = logReturns(baseClose);
  const compareRet = logReturns(compareClose);
  const baseSpread = sampleStd(baseRet.filter((value) => Number.isFinite(value)));
  const compareSpread = sampleStd(compareRet.filter((value) => Number.isFinite(value)));
  if (baseSpread == null || compareSpread == null || compareSpread === 0) return null;
  const scale = baseSpread / compareSpread;
  const base: number[] = [100];
  const compare: number[] = [100];
  for (let i = 0; i < baseRet.length; i += 1) {
    const baseStep = Number.isFinite(baseRet[i]) ? baseRet[i] : 0;
    const compareStep = Number.isFinite(compareRet[i]) ? compareRet[i] * scale : 0;
    base.push(base[base.length - 1] * Math.exp(baseStep));
    compare.push(compare[compare.length - 1] * Math.exp(compareStep));
  }
  return { base, compare };
}

export function presentPair(rows: AlignedBar[], mode: NormMode): PairSeries | null {
  if (rows.length < 2) return null;
  const times = rows.map((row) => row.time);
  if (mode === 'price') {
    return {
      baseCandles: rows.map((row) => scaleCandle(row.base, (value) => value)),
      baseLine: null,
      compareLine: rows.map((row) => ({ time: row.time, value: row.compare.close })),
      dualScale: true,
    };
  }
  if (mode === 'index') {
    const base0 = rows[0].base.close;
    const compare0 = rows[0].compare.close;
    if (!(base0 > 0) || !(compare0 > 0)) return null;
    return {
      baseCandles: rows.map((row) => scaleCandle(row.base, (value) => (value / base0) * 100)),
      baseLine: null,
      compareLine: rows.map((row) => ({ time: row.time, value: (row.compare.close / compare0) * 100 })),
      dualScale: false,
    };
  }
  if (mode === 'zscore') {
    const baseClose = rows.map((row) => row.base.close);
    const compareClose = rows.map((row) => row.compare.close);
    const baseCenter = mean(baseClose);
    const compareCenter = mean(compareClose);
    const baseSpread = sampleStd(baseClose);
    const compareSpread = sampleStd(compareClose);
    if (baseCenter == null || compareCenter == null || baseSpread == null || compareSpread == null) return null;
    if (baseSpread === 0 || compareSpread === 0) return null;
    return {
      baseCandles: rows.map((row) => scaleCandle(row.base, (value) => (value - baseCenter) / baseSpread)),
      baseLine: null,
      compareLine: compareClose.map((value, i) => ({ time: times[i], value: (value - compareCenter) / compareSpread })),
      dualScale: false,
    };
  }
  const matched = volMatched(
    rows.map((row) => row.base.close),
    rows.map((row) => row.compare.close),
  );
  if (!matched) return null;
  return {
    baseCandles: null,
    baseLine: matched.base.map((value, i) => ({ time: times[i], value })),
    compareLine: matched.compare.map((value, i) => ({ time: times[i], value })),
    dualScale: false,
  };
}
