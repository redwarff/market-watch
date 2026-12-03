import { canonicalParams, sha256 } from './hash.ts';
import {
  ATH_MIN_HISTORY,
  DRAWDOWN_LEVELS,
  MIN_DECISIVE,
  RANGES,
  crossingEvents,
  drawdownFlags,
  wilson,
  type Hit,
} from './barrier.ts';
import type { Bar } from './types.ts';

/** Bounce measured from the entry close. Floor measured from the reference high. */
export const RECOVERY = 0.03;
export const FLOOR = 0.2;

const LIVE_LEVELS = DRAWDOWN_LEVELS.filter((level) => level < FLOOR - 1e-12);
const FAMILY_TRIALS = RANGES.length * LIVE_LEVELS.length;

export type RecoveryHit = Hit | 'already';

export type RecoveryEvent = {
  date: string;
  index: number;
  hit: RecoveryHit;
  resolvedOn: string;
  resolvedIndex: number;
  sessions: number;
  peak: number;
  close: number;
  /** Driftless chance of touching +3% before the floor, from the two distances. */
  nullShare: number | null;
};

export type RecoverySplit = {
  n: number;
  already: number;
  up: number;
  down: number;
  tie: number;
  censored: number;
  decisive: number;
  upShare: number | null;
  /** Bounce count divided by floor count. */
  factor: number | null;
  nullShare: number | null;
  nullFactor: number | null;
  wilsonLow: number | null;
  wilsonHigh: number | null;
  medianSessions: number | null;
  medianUp: number | null;
  medianDown: number | null;
};

export type RecoveryWindow = RecoverySplit & {
  name: 'discovery' | 'holdout';
  start: string;
  end: string;
  /** Separate paths: the next entry waits until this race has finished. Judged against the distance share. */
  separate: RecoverySplit;
  distinct: boolean;
  halfAgrees: boolean | null;
  z: number | null;
  events: RecoveryEvent[];
};

export type RecoveryCell = {
  rangeId: string;
  rangeLabel: string;
  sessions: number | null;
  level: number;
  live: boolean;
  name: string;
  predicateId: string;
  codeHash: string;
  familyTrials: number;
  discovery: RecoveryWindow;
  holdout: RecoveryWindow;
};

export type RecoveryStudy = {
  recovery: number;
  floor: number;
  discoveryEnd: string;
  holdoutStart: string;
  familyTrials: number;
  cells: RecoveryCell[];
};

export function runRecoveryStudy(
  bars: Bar[],
  discoveryEnd = '2018-12-31',
  holdoutStart = '2019-01-01',
): RecoveryStudy {
  const codeHash = sha256(referencePeak.toString() + resolveRecovery.toString() + scoreEntries.toString());
  const cells: RecoveryCell[] = [];
  for (const range of RANGES) {
    for (const level of DRAWDOWN_LEVELS) {
      const flags = drawdownFlags(bars, range.sessions, level, range.sessions ?? ATH_MIN_HISTORY);
      const entries = crossingEvents(bars, flags);
      const events = scoreEntries(bars, entries.map((entry) => entry.index), range.sessions);
      const name = `${range.id}-recover-${Math.round(level * 100)}`;
      const params = {
        range: range.id,
        sessions: range.sessions ?? 'expanding',
        drawdown: level,
        recovery: RECOVERY,
        floor: FLOOR,
        horizon: 'tape',
        entries: 'same-crossing',
      };
      cells.push({
        rangeId: range.id,
        rangeLabel: range.label,
        sessions: range.sessions,
        level,
        live: level < FLOOR - 1e-12,
        name,
        predicateId: sha256(`${name}|${canonicalParams(params)}|${codeHash}`).slice(0, 16),
        codeHash,
        familyTrials: FAMILY_TRIALS,
        discovery: windowOf('discovery', events.filter((event) => event.date <= discoveryEnd)),
        holdout: windowOf('holdout', events.filter((event) => event.date >= holdoutStart)),
      });
    }
  }
  return { recovery: RECOVERY, floor: FLOOR, discoveryEnd, holdoutStart, familyTrials: FAMILY_TRIALS, cells };
}

/** Highest high of the same window the dip rule used, frozen on the entry day. */
export function referencePeak(bars: Bar[], index: number, sessions: number | null): number {
  const start = sessions == null ? 0 : Math.max(0, index - sessions + 1);
  let peak = 0;
  for (let i = start; i <= index; i += 1) peak = Math.max(peak, bars[i].high);
  return peak;
}

/**
 * From the entry close, a bounce is a later high at +recovery.
 * A floor is a later low at `floor` below the reference high.
 * The floor is not below the close when the dip is already that deep: `already`.
 * The scan runs to the end of the tape. A 252-session cap would favor the nearer barrier.
 */
export function resolveRecovery(
  bars: Bar[],
  index: number,
  peak: number,
  recovery = RECOVERY,
  floor = FLOOR,
): { hit: RecoveryHit; at: number } {
  const entry = bars[index].close;
  const down = peak * (1 - floor);
  if (!(entry > 0) || !(peak > 0) || !(down < entry)) return { hit: 'already', at: index };
  const up = entry * (1 + recovery);
  const last = bars.length - 1;
  for (let j = index + 1; j <= last; j += 1) {
    const hitUp = bars[j].high >= up;
    const hitDown = bars[j].low <= down;
    if (hitUp && hitDown) return { hit: 'tie', at: j };
    if (hitUp) return { hit: 'up', at: j };
    if (hitDown) return { hit: 'down', at: j };
  }
  return { hit: 'censored', at: last };
}

/** Chance a driftless path touches the nearer barrier first, from the two dollar distances. */
export function distanceShare(close: number, peak: number, recovery = RECOVERY, floor = FLOOR): number | null {
  const down = peak * (1 - floor);
  const dUp = close * recovery;
  const dDown = close - down;
  if (!(dUp > 0) || !(dDown > 0)) return null;
  return dDown / (dUp + dDown);
}

export function scoreEntries(bars: Bar[], indexes: number[], sessions: number | null): RecoveryEvent[] {
  return indexes.map((index) => {
    const peak = referencePeak(bars, index, sessions);
    const resolved = resolveRecovery(bars, index, peak);
    return {
      date: bars[index].date,
      index,
      hit: resolved.hit,
      resolvedOn: bars[resolved.at].date,
      resolvedIndex: resolved.at,
      sessions: resolved.at - index,
      peak,
      close: bars[index].close,
      nullShare: distanceShare(bars[index].close, peak),
    };
  });
}

/** Keep a later entry only after the earlier race has finished. */
export function separatePaths(events: RecoveryEvent[]): RecoveryEvent[] {
  const kept: RecoveryEvent[] = [];
  let next = 0;
  for (const event of events) {
    if (event.hit === 'already' || event.index < next) continue;
    kept.push(event);
    next = event.resolvedIndex + 1;
  }
  return kept;
}

export function summarizeRecovery(events: RecoveryEvent[]): RecoverySplit {
  const already = events.filter((event) => event.hit === 'already').length;
  const up = events.filter((event) => event.hit === 'up').length;
  const down = events.filter((event) => event.hit === 'down').length;
  const tie = events.filter((event) => event.hit === 'tie').length;
  const censored = events.filter((event) => event.hit === 'censored').length;
  const decisive = up + down;
  const interval = wilson(up, decisive);
  const decisiveEvents = events.filter((event) => event.hit === 'up' || event.hit === 'down');
  const nullShare = mean(decisiveEvents.map((event) => event.nullShare).filter((value): value is number => value != null));
  const finished = events.filter((event) => event.hit === 'up' || event.hit === 'down' || event.hit === 'tie');
  return {
    n: events.length - already,
    already,
    up,
    down,
    tie,
    censored,
    decisive,
    upShare: decisive === 0 ? null : up / decisive,
    factor: down === 0 ? null : up / down,
    nullShare,
    nullFactor: nullShare == null || nullShare <= 0 || nullShare >= 1 ? null : nullShare / (1 - nullShare),
    wilsonLow: interval[0],
    wilsonHigh: interval[1],
    medianSessions: median(finished.map((event) => event.sessions)),
    medianUp: median(events.filter((event) => event.hit === 'up').map((event) => event.sessions)),
    medianDown: median(events.filter((event) => event.hit === 'down').map((event) => event.sessions)),
  };
}

function windowOf(name: 'discovery' | 'holdout', events: RecoveryEvent[]): RecoveryWindow {
  const split = summarizeRecovery(events);
  const separate = summarizeRecovery(separatePaths(events));
  const distinct =
    separate.decisive >= MIN_DECISIVE &&
    separate.wilsonLow != null &&
    separate.wilsonHigh != null &&
    separate.nullShare != null &&
    (separate.wilsonHigh < separate.nullShare || separate.wilsonLow > separate.nullShare);
  return {
    name,
    start: events[0]?.date ?? '',
    end: events[events.length - 1]?.date ?? '',
    ...split,
    separate,
    distinct,
    halfAgrees: halvesAgree(events, split.nullShare),
    z: scoreZ(split.up, split.decisive, split.nullShare),
    events,
  };
}

function halvesAgree(events: RecoveryEvent[], nullShare: number | null): boolean | null {
  const decisive = events.filter((event) => event.hit === 'up' || event.hit === 'down');
  if (decisive.length < 16 || nullShare == null) return null;
  const mid = decisive[Math.floor((decisive.length - 1) / 2)].date;
  const first = summarizeRecovery(decisive.filter((event) => event.date <= mid));
  const second = summarizeRecovery(decisive.filter((event) => event.date > mid));
  if (first.upShare == null || second.upShare == null || first.decisive < 8 || second.decisive < 8) return null;
  return first.upShare > nullShare === second.upShare > nullShare;
}

/** Score test of the bounce share against a known distance share. Paths can overlap, so this z is generous. */
function scoreZ(successes: number, n: number, nullShare: number | null): number | null {
  if (n < 2 || nullShare == null || nullShare <= 0 || nullShare >= 1) return null;
  const se2 = (nullShare * (1 - nullShare)) / n;
  if (se2 === 0) return null;
  return (successes / n - nullShare) / Math.sqrt(se2);
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
