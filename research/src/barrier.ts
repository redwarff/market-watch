import { canonicalParams, sha256 } from './hash.ts';
import type { Bar } from './types.ts';

export const DRAWDOWN_LEVELS = [0.05, 0.08, 0.11, 0.14, 0.17, 0.2] as const;
export const BARRIER = 0.03;
export const PATH_HORIZON = 252;
export const MIN_DECISIVE = 20;
export const ATH_MIN_HISTORY = 21;

export const RANGES = [
  { id: '1-month', sessions: 21 as number | null, label: '1-month high' },
  { id: '12-month', sessions: 252 as number | null, label: '12-month high' },
  { id: 'all-time', sessions: null, label: 'all-time high' },
] as const;

export type Hit = 'up' | 'down' | 'tie' | 'open' | 'censored';

export type PathEvent = {
  date: string;
  index: number;
  hit: Hit;
  resolvedOn: string;
  sessions: number;
};

export type Split = {
  n: number;
  up: number;
  down: number;
  tie: number;
  open: number;
  censored: number;
  decisive: number;
  upShare: number | null;
  wilsonLow: number | null;
  wilsonHigh: number | null;
  medianSessions: number | null;
};

export type DrawdownCell = {
  rangeId: string;
  rangeLabel: string;
  sessions: number | null;
  level: number;
  name: string;
  predicateId: string;
  codeHash: string;
  familyTrials: number;
  discovery: CellWindow;
  holdout: CellWindow;
};

export type CellWindow = Split & {
  name: 'discovery' | 'holdout';
  start: string;
  end: string;
  baseline: Split;
  upShareGap: number | null;
  z: number | null;
  distinct: boolean;
  halfAgrees: boolean | null;
  events: PathEvent[];
};

export type DrawdownStudy = {
  barrier: number;
  horizon: number;
  discoveryEnd: string;
  holdoutStart: string;
  familyTrials: number;
  baselineDiscovery: Split;
  baselineHoldout: Split;
  cells: DrawdownCell[];
};

const FAMILY = 'drawdown-from-high';
const FAMILY_TRIALS = RANGES.length * DRAWDOWN_LEVELS.length;

export function runDrawdownStudy(
  bars: Bar[],
  discoveryEnd = '2018-12-31',
  holdoutStart = '2019-01-01',
): DrawdownStudy {
  const codeHash = sha256(drawdownFlags.toString() + resolvePath.toString());
  const holdoutIndex = Math.max(0, bars.findIndex((bar) => bar.date >= holdoutStart));
  const baselineDiscovery = summarize(baselineEvents(bars, 252, discoveryEnd));
  const baselineHoldout = summarize(baselineEvents(bars, holdoutIndex, null));
  const cells: DrawdownCell[] = [];
  for (const range of RANGES) {
    for (const level of DRAWDOWN_LEVELS) {
      const flags = drawdownFlags(bars, range.sessions, level, range.sessions ?? ATH_MIN_HISTORY);
      const events = crossingEvents(bars, flags);
      const name = `${range.id}-below-${Math.round(level * 100)}`;
      const params = {
        range: range.id,
        sessions: range.sessions ?? 'expanding',
        drawdown: level,
        barrier: BARRIER,
        horizon: PATH_HORIZON,
      };
      const discoveryEvents = events.filter((event) => event.date <= discoveryEnd);
      const holdoutEvents = events.filter((event) => event.date >= holdoutStart);
      cells.push({
        rangeId: range.id,
        rangeLabel: range.label,
        sessions: range.sessions,
        level,
        name,
        predicateId: sha256(`${name}|${canonicalParams(params)}|${codeHash}`).slice(0, 16),
        codeHash,
        familyTrials: FAMILY_TRIALS,
        discovery: cellWindow('discovery', discoveryEvents, baselineDiscovery),
        holdout: cellWindow('holdout', holdoutEvents, baselineHoldout),
      });
    }
  }
  return {
    barrier: BARRIER,
    horizon: PATH_HORIZON,
    discoveryEnd,
    holdoutStart,
    familyTrials: FAMILY_TRIALS,
    baselineDiscovery,
    baselineHoldout,
    cells,
  };
}

/** Close is at least `level` below the highest high of the window ending today. */
export function drawdownFlags(bars: Bar[], sessions: number | null, level: number, minHistory: number): boolean[] {
  const flags = bars.map(() => false);
  if (sessions == null) {
    let peak = 0;
    for (let i = 0; i < bars.length; i += 1) {
      peak = Math.max(peak, bars[i].high);
      if (i + 1 < minHistory || !(bars[i].close > 0) || !(peak > 0)) continue;
      flags[i] = 1 - bars[i].close / peak >= level - 1e-12;
    }
    return flags;
  }
  const deque: number[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    while (deque.length > 0 && deque[0] <= i - sessions) deque.shift();
    while (deque.length > 0 && bars[deque[deque.length - 1]].high <= bars[i].high) deque.pop();
    deque.push(i);
    if (i + 1 < Math.max(sessions, minHistory)) continue;
    const peak = bars[deque[0]].high;
    if (!(bars[i].close > 0) || !(peak > 0)) continue;
    flags[i] = 1 - bars[i].close / peak >= level - 1e-12;
  }
  return flags;
}

/**
 * From the close, the first later session whose high reaches +barrier or whose low
 * reaches -barrier. Both on the same session is a tie: daily bars cannot order them.
 * `censored` means the tape ended before the horizon.
 */
export function resolvePath(bars: Bar[], index: number, barrier = BARRIER, horizon = PATH_HORIZON): { hit: Hit; at: number } {
  const entry = bars[index].close;
  const up = entry * (1 + barrier);
  const down = entry * (1 - barrier);
  const last = Math.min(bars.length - 1, index + horizon);
  for (let j = index + 1; j <= last; j += 1) {
    const hitUp = bars[j].high >= up;
    const hitDown = bars[j].low <= down;
    if (hitUp && hitDown) return { hit: 'tie', at: j };
    if (hitUp) return { hit: 'up', at: j };
    if (hitDown) return { hit: 'down', at: j };
  }
  return { hit: last < index + horizon ? 'censored' : 'open', at: last };
}

/** First day of each dip, and the next dip cannot start until that path has finished. */
export function crossingEvents(bars: Bar[], on: boolean[]): PathEvent[] {
  const events: PathEvent[] = [];
  let next = 0;
  for (let i = 0; i < bars.length - 1; i += 1) {
    if (i < next || !on[i] || (i > 0 && on[i - 1])) continue;
    const resolved = resolvePath(bars, i);
    events.push({
      date: bars[i].date,
      index: i,
      hit: resolved.hit,
      resolvedOn: bars[resolved.at].date,
      sessions: resolved.at - i,
    });
    next = resolved.at + 1;
  }
  return events;
}

/** Non-overlapping ±barrier paths. The next entry starts the session after the previous path finishes. */
export function baselineEvents(bars: Bar[], startIndex: number, end: string | null): PathEvent[] {
  const events: PathEvent[] = [];
  let i = startIndex;
  while (i < bars.length - 1) {
    if (end && bars[i].date > end) break;
    const resolved = resolvePath(bars, i);
    events.push({
      date: bars[i].date,
      index: i,
      hit: resolved.hit,
      resolvedOn: bars[resolved.at].date,
      sessions: resolved.at - i,
    });
    i = resolved.at + 1;
  }
  return events;
}

export function summarize(events: PathEvent[]): Split {
  const up = events.filter((event) => event.hit === 'up').length;
  const down = events.filter((event) => event.hit === 'down').length;
  const tie = events.filter((event) => event.hit === 'tie').length;
  const open = events.filter((event) => event.hit === 'open').length;
  const censored = events.filter((event) => event.hit === 'censored').length;
  const decisive = up + down;
  const interval = wilson(up, decisive);
  const finished = events.filter((event) => event.hit === 'up' || event.hit === 'down' || event.hit === 'tie');
  return {
    n: events.length,
    up,
    down,
    tie,
    open,
    censored,
    decisive,
    upShare: decisive === 0 ? null : up / decisive,
    wilsonLow: interval[0],
    wilsonHigh: interval[1],
    medianSessions: median(finished.map((event) => event.sessions)),
  };
}

export function wilson(successes: number, n: number, z = 1.96): [number | null, number | null] {
  if (n <= 0) return [null, null];
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return [center - margin, center + margin];
}

function cellWindow(name: 'discovery' | 'holdout', events: PathEvent[], baseline: Split): CellWindow {
  const split = summarize(events);
  const gap = split.upShare == null || baseline.upShare == null ? null : split.upShare - baseline.upShare;
  const z = proportionZ(split.up, split.decisive, baseline.up ?? 0, baseline.decisive);
  const distinct =
    split.decisive >= MIN_DECISIVE &&
    split.wilsonLow != null &&
    split.wilsonHigh != null &&
    baseline.upShare != null &&
    (split.wilsonHigh < baseline.upShare || split.wilsonLow > baseline.upShare);
  return {
    name,
    start: events[0]?.date ?? '',
    end: events[events.length - 1]?.date ?? '',
    ...split,
    baseline,
    upShareGap: gap,
    z,
    distinct,
    halfAgrees: halvesAgree(events, baseline.upShare),
    events,
  };
}

function halvesAgree(events: PathEvent[], baseline: number | null): boolean | null {
  const decisive = events.filter((event) => event.hit === 'up' || event.hit === 'down');
  if (decisive.length < 16 || baseline == null) return null;
  const mid = decisive[Math.floor((decisive.length - 1) / 2)].date;
  const first = summarize(decisive.filter((event) => event.date <= mid));
  const second = summarize(decisive.filter((event) => event.date > mid));
  if (first.upShare == null || second.upShare == null || first.decisive < 8 || second.decisive < 8) return null;
  const firstAbove = first.upShare > baseline;
  const secondAbove = second.upShare > baseline;
  return firstAbove === secondAbove;
}

function proportionZ(successA: number, nA: number, successB: number, nB: number): number | null {
  if (nA < 2 || nB < 2) return null;
  const pA = successA / nA;
  const pB = successB / nB;
  const se2 = (pA * (1 - pA)) / nA + (pB * (1 - pB)) / nB;
  if (se2 === 0) return pA === pB ? 0 : Math.sign(pA - pB) * Infinity;
  return (pA - pB) / Math.sqrt(se2);
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export { FAMILY };
