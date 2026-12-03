import type { Hit } from './barrier.ts';
import { FLOOR, RECOVERY, summarizeRecovery, type RecoveryEvent, type RecoverySplit } from './recovery.ts';
import type { Bar } from './types.ts';

/** How far the floor sits below the entry close, as a fraction of that close. */
export function downFraction(close: number, peak: number, floor = FLOOR): number | null {
  const room = close - peak * (1 - floor);
  if (!(close > 0) || !(room > 0)) return null;
  return room / close;
}

/** Median floor distance of the dip entries, in fraction of the entry close. */
export function medianDownFraction(events: RecoveryEvent[]): number | null {
  const values = events
    .filter((event) => event.hit !== 'already')
    .map((event) => downFraction(event.close, event.peak))
    .filter((value): value is number => value != null)
    .sort((a, b) => a - b);
  if (values.length === 0) return null;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 === 1 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

/**
 * Non-overlapping entries on ordinary days. Up is `upFrac` above the close.
 * Down is `downFrac` below the close, the same percent the dip entries faced.
 * The next entry starts the session after the path finishes.
 */
export function ordinaryEvents(
  bars: Bar[],
  startIndex: number,
  end: string | null,
  downFrac: number,
  upFrac = RECOVERY,
): RecoveryEvent[] {
  if (!(downFrac > 0) || !(downFrac < 1) || !(upFrac > 0)) return [];
  const events: RecoveryEvent[] = [];
  let i = Math.max(0, startIndex);
  while (i < bars.length - 1) {
    if (end && bars[i].date > end) break;
    const resolved = resolveFractions(bars, i, upFrac, downFrac);
    const close = bars[i].close;
    events.push({
      date: bars[i].date,
      index: i,
      hit: resolved.hit,
      resolvedOn: bars[resolved.at].date,
      resolvedIndex: resolved.at,
      sessions: resolved.at - i,
      peak: (close * (1 - downFrac)) / (1 - FLOOR),
      close,
      nullShare: downFrac / (upFrac + downFrac),
    });
    i = resolved.at + 1;
  }
  return events;
}

export function ordinarySplit(
  bars: Bar[],
  startIndex: number,
  end: string | null,
  downFrac: number,
): RecoverySplit {
  return summarizeRecovery(ordinaryEvents(bars, startIndex, end, downFrac));
}

function resolveFractions(bars: Bar[], index: number, upFrac: number, downFrac: number): { hit: Hit; at: number } {
  const entry = bars[index].close;
  const up = entry * (1 + upFrac);
  const down = entry * (1 - downFrac);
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
